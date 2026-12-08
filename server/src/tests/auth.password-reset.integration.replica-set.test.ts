import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import type { Application } from "express";

const replicaUri = process.env.MONGO_REPLICA_URI;
const describeReplica = replicaUri ? describe : describe.skip;

const SMTP_ENV = {
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  SMTP_FROM: "ParcelPro <no-reply@example.test>",
  SMTP_USER: "smtp-user",
  SMTP_PASS: "smtp-pass",
};

const setBaseEnv = () => {
  process.env.NODE_ENV = "test";
  process.env.PORT = "5000";
  process.env.MONGO_URI = replicaUri ?? "mongodb://127.0.0.1:27017/parcelpro_test";
  process.env.CORS_ORIGIN = "http://localhost:3000";
  process.env.APP_NAME = "ParcelPro API";
  process.env.JWT_ACCESS_SECRET = "test-access-secret-at-least-32-characters-long";
  process.env.JWT_ACCESS_EXPIRES_IN = "15m";
  process.env.REFRESH_TOKEN_EXPIRES_DAYS = "7";
  process.env.REFRESH_TOKEN_COOKIE_NAME = "pp_refresh";
  process.env.CSRF_COOKIE_NAME = "pp_csrf";
  process.env.COOKIE_SECURE = "false";
  process.env.COOKIE_SAME_SITE = "strict";
  process.env.TRUST_PROXY = "false";
  process.env.PASSWORD_RESET_TOKEN_EXPIRES_MINUTES = "30";
  process.env.PASSWORD_RESET_URL_BASE = "https://app.parcelpro.test/reset-password";
  process.env.RATE_LIMIT_WINDOW_MS = "900000";
  process.env.RATE_LIMIT_MAX = "1000";
  process.env.AUTH_RATE_LIMIT_WINDOW_MS = "900000";
  process.env.AUTH_RATE_LIMIT_MAX = "1000";
  Object.assign(process.env, SMTP_ENV);
};

const clearSmtpEnv = () => {
  for (const k of Object.keys(SMTP_ENV)) delete (process.env as Record<string, string | undefined>)[k];
};

const uniqueEmail = (prefix: string) => `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2)}@example.test`;
const ORIGIN = "https://app.parcelpro.test";


describeReplica("P3-G forgot/reset password (real MongoDB replica set)", () => {
  let app: Application;
  let sendMailMock: ReturnType<typeof vi.fn>;

  const loadApp = async () => {
    vi.resetModules();
    sendMailMock = vi.fn().mockResolvedValue({ messageId: "msg-1" });
    vi.doMock("nodemailer", () => ({
      default: { createTransport: vi.fn(() => ({ sendMail: sendMailMock })) },
      createTransport: vi.fn(() => ({ sendMail: sendMailMock })),
    }));
    const { createApp } = await import("../app");
    app = createApp();
  };

  beforeAll(async () => {
    setBaseEnv();
    await mongoose.connect(replicaUri as string);
    if (!/test/i.test(mongoose.connection.name)) {
      throw new Error(`Refusing to run destructive tests against non-test db "${mongoose.connection.name}"`);
    }
    // ensure tx support
    const probe = await mongoose.connection.createCollection(`tx_probe_${Date.now()}`);
    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      await mongoose.connection.collection(probe.collectionName).insertOne({ ok: true }, { session });
      await session.commitTransaction();
    } finally {
      await session.endSession();
      await probe.drop().catch(() => undefined);
    }
    await loadApp();
  });

  beforeEach(async () => {
    setBaseEnv();
    await loadApp();
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const createLocalCustomer = async (overrides: Record<string, unknown> = {}) => {
    const { User } = await import("../modules/users/user.model");
    const { hashPassword } = await import("../utils/password");
    const email = (overrides.email as string) ?? uniqueEmail("local");
    const password = (overrides.password as string) ?? "CorrectHorse1!";
    const user = await User.create({
      name: "Local Customer",
      email,
      role: "customer",
      status: "active",
      passwordHash: await hashPassword(password),
      authProviders: ["local"],
      isEmailVerified: true,
      mustChangePassword: false,
      failedLoginCount: 0,
      tokenVersion: 0,
      ...overrides,
    });
    return { user, email, password };
  };

  const createGoogleOnlyCustomer = async (overrides: Record<string, unknown> = {}) => {
    const { User } = await import("../modules/users/user.model");
    const email = (overrides.email as string) ?? uniqueEmail("google");
    const user = await User.create({
      name: "Google Customer",
      email,
      role: "customer",
      status: "active",
      authProviders: ["google"],
      google: { googleId: `gid-${Math.random().toString(36).slice(2)}`, email, emailVerified: true, linkedAt: new Date() },
      isEmailVerified: true,
      mustChangePassword: false,
      failedLoginCount: 0,
      tokenVersion: 0,
      ...overrides,
    });
    return { user, email };
  };

  const login = async (email: string, password: string) =>
    request(app).post("/api/v1/auth/login").set("Origin", ORIGIN).send({ email, password });

  it("returns generic 200 for unknown email and does not create token/email/audit", async () => {
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { AuditLog } = await import("../modules/audit/audit-log.model");
    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email: "nobody@example.test" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, data: null });
    expect(res.body.message).toMatch(/if an account matches/i);
    expect(await PasswordResetToken.countDocuments({})).toBe(0);
    expect(sendMailMock).not.toHaveBeenCalled();
    const audits = await AuditLog.find({ action: { $in: ["auth.password_reset_requested", "auth.password_reset_delivery_failed"] } }).lean().exec();
    expect(audits).toHaveLength(0);
  });

  it("sends reset for eligible active local customer; generic response; stores only hash; no raw token in logs/audit", async () => {
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { AuditLog } = await import("../modules/audit/audit-log.model");
    const { email, user } = await createLocalCustomer();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email });
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/if an account matches/i);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const mailArg = sendMailMock.mock.calls[0]?.[0] as Record<string, string>;
    expect(mailArg.to).toBe(email);
    expect(mailArg.text).toContain("https://app.parcelpro.test/reset-password?token=");
    const token = new URL((mailArg.text ?? "").match(/https:\/\/[^\s]+/)![0]).searchParams.get("token");
    expect(token).toBeTruthy();

    const rec = await PasswordResetToken.findOne({ userId: user._id }).select("+tokenHash").lean().exec();
    expect(rec).toBeTruthy();
    expect(rec?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(rec?.tokenHash).not.toBe(token);
    expect(JSON.stringify(rec)).not.toContain(token as string);

    const audits = await AuditLog.find({ action: "auth.password_reset_requested" }).lean().exec();
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(audits[0])).not.toContain(token as string);
    expect(JSON.stringify(audits[0])).not.toContain("tokenHash");
    const logged = JSON.stringify([warnSpy.mock.calls, errSpy.mock.calls]);
    expect(logged).not.toContain(token as string);
  });

  it("sends reset for active Google-only customer (no local password)", async () => {
    const { email } = await createGoogleOnlyCustomer();
    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email });
    expect(res.status).toBe(200);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });

  it("returns generic 200 and creates no token for suspended/deactivated/admin/operator/non-customer", async () => {
    const { User } = await import("../modules/users/user.model");
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { hashPassword } = await import("../utils/password");
    const pwd = await hashPassword("CorrectHorse1!");

    const cases = [
      { name: "Suspended", email: uniqueEmail("susp"), role: "customer", status: "suspended", passwordHash: pwd, authProviders: ["local"] },
      { name: "Deactivated", email: uniqueEmail("deact"), role: "customer", status: "deactivated", passwordHash: pwd, authProviders: ["local"] },
      { name: "Admin", email: uniqueEmail("admin"), role: "admin", status: "active", passwordHash: pwd, authProviders: ["local"] },
      { name: "Operator", email: uniqueEmail("op"), role: "operator", status: "active", passwordHash: pwd, authProviders: ["local"], branchId: new mongoose.Types.ObjectId() },
    ] as Array<Record<string, unknown>>;

    for (const c of cases) {
      await User.create({ ...c, isEmailVerified: true, mustChangePassword: false, failedLoginCount: 0, tokenVersion: 0 });
      const res = await request(app).post("/api/v1/auth/forgot-password").send({ email: c.email });
      expect(res.status).toBe(200);
      expect(res.body.message).toMatch(/if an account matches/i);
    }
    expect(await PasswordResetToken.countDocuments({})).toBe(0);
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it("deterministic forgot-password eligibility race: no token/email when user becomes ineligible before authoritative re-check", async () => {
    const { user, email } = await createLocalCustomer();
    const { authService } = await import("../modules/auth/auth.service");
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { User } = await import("../modules/users/user.model");

    await authService.forgotPassword(
      { email },
      { ip: "127.0.0.1", userAgent: "test-agent" },
      {
        beforeTokenCreate: async ({ session }) => {
          // Deterministic race: account becomes ineligible before authoritative in-tx eligibility re-read.
          await User.updateOne({ _id: user._id }, { $set: { status: "suspended" } }, { session }).exec();
        },
      },
    );

    expect(await PasswordResetToken.countDocuments({ userId: user._id })).toBe(0);
    expect(sendMailMock).not.toHaveBeenCalled();
    const after = await User.findById(user._id).select("+passwordHash").lean().exec();
    expect(after?.status).toBe("suspended");
  });

  it("concurrent forgot-password requests create only one active latest token (others invalidated)", async () => {
    const { email } = await createLocalCustomer();
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");

    const [r1, r2] = await Promise.all([
      request(app).post("/api/v1/auth/forgot-password").send({ email }),
      request(app).post("/api/v1/auth/forgot-password").send({ email }),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(sendMailMock).toHaveBeenCalledTimes(2);

    const tokens = await PasswordResetToken.find({}).select("+tokenHash").sort({ createdAt: 1 }).lean().exec();
    expect(tokens.length).toBe(2);
    const valid = tokens.filter((t) => !t.invalidatedAt && !t.usedAt);
    expect(valid.length).toBe(1);
    const latest = tokens[tokens.length - 1];
    expect(valid[0]?._id.toString()).toBe(latest?._id.toString());
  });

  it("forgot-password validation rejects malformed email and unknown fields", async () => {
    const bad = await request(app).post("/api/v1/auth/forgot-password").send({ email: "not-an-email" });
    expect(bad.status).toBe(400);
    const extra = await request(app).post("/api/v1/auth/forgot-password").send({ email: "a@example.test", role: "admin" });
    expect(extra.status).toBe(400);
  });

  it("mailer unavailable preflight returns uniform 503 before any account lookup and sends nothing", async () => {
    clearSmtpEnv();
    await loadApp();
    const { userService } = await import("../modules/users/user.service");
    const lookupSpy = vi.spyOn(userService, "findByNormalizedEmail");
    const { User } = await import("../modules/users/user.model");
    const { hashPassword } = await import("../utils/password");
    await User.create({ name: "Mailer User", email: "x@example.test", role: "customer", status: "active", passwordHash: await hashPassword("CorrectHorse1!"), authProviders: ["local"], isEmailVerified: true, mustChangePassword: false, failedLoginCount: 0, tokenVersion: 0 });

    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email: "x@example.test" });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("PASSWORD_RESET_MAILER_UNAVAILABLE");
    expect(lookupSpy).not.toHaveBeenCalled();
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it("SMTP delivery failure after token creation invalidates token, returns generic 200, records safe audit, and leaks nothing", async () => {
    const { email } = await createLocalCustomer();
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { AuditLog } = await import("../modules/audit/audit-log.model");
    sendMailMock.mockRejectedValueOnce(new Error("smtp down"));
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email });
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/if an account matches/i);

    const rec = await PasswordResetToken.findOne({}).select("+tokenHash").lean().exec();
    expect(rec).toBeTruthy();
    expect(rec?.invalidatedAt).toBeTruthy();
    expect(rec?.usedAt).toBeFalsy();

    const audits = await AuditLog.find({ action: "auth.password_reset_delivery_failed" }).lean().exec();
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(audits[0])).not.toContain("token=");
    expect(JSON.stringify(audits[0])).not.toContain("smtp-pass");

    const logged = JSON.stringify([warnSpy.mock.calls, errSpy.mock.calls]);
    expect(logged).not.toContain("smtp-pass");
  });

  it("resets password for active local customer, clears lockout, revokes sessions/families, increments tokenVersion, old tokens rejected", async () => {
    const { User } = await import("../modules/users/user.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { AuditLog } = await import("../modules/audit/audit-log.model");
    const { email, password, user } = await createLocalCustomer({ failedLoginCount: 4, lockUntil: new Date(Date.now() + 60_000) });

    // Locked account cannot login (control), but reset should clear lockout.
    const lockedLogin = await login(email, password);
    expect(lockedLogin.status).toBe(401);

    // Seed an active session to prove reset revokes existing sessions/families.
    const { sessionService } = await import("../modules/sessions/session.service");
    const seeded = await sessionService.createSession({
      userId: user._id,
      role: "customer",
      ip: "127.0.0.1",
      userAgent: "test-agent",
    });
    void (seeded as unknown as { accessToken?: string }).accessToken;
    const oldRefresh = seeded.tokens.refreshToken;
    const oldCsrf = seeded.tokens.csrfToken;

    const forgot = await request(app).post("/api/v1/auth/forgot-password").send({ email });
    expect(forgot.status).toBe(200);
    const mailArg = sendMailMock.mock.calls[0]?.[0] as Record<string, string>;
    const token = new URL((mailArg.text ?? "").match(/https:\/\/[^\s]+/)![0]).searchParams.get("token")!;

    const resetRes = await request(app).post("/api/v1/auth/reset-password").send({ token, newPassword: "NewCorrectHorse1!" });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.message).toMatch(/password reset successful/i);
    expect(resetRes.headers["set-cookie"]).toBeUndefined();
    expect(JSON.stringify(resetRes.body)).not.toContain("accessToken");

    const updated = await User.findOne({ email }).select("+passwordHash +google").lean().exec();
    expect(updated?.failedLoginCount).toBe(0);
    expect(updated?.lockUntil).toBeFalsy();
    expect(updated?.tokenVersion).toBe(1);
    expect(updated?.mustChangePassword).toBe(false);
    expect(updated?.passwordChangedAt).toBeTruthy();

    // Seeded session should no longer be refreshable after reset.
    const refreshOld = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", `pp_refresh=${oldRefresh}; pp_csrf=${oldCsrf}`)
      .set("X-CSRF-Token", oldCsrf);
    expect(refreshOld.status).toBe(401);
    expect(["SESSION_REVOKED", "SESSION_FAMILY_REVOKED", "SESSION_INVALID", "REFRESH_TOKEN_REUSE_DETECTED"]).toContain(refreshOld.body?.error?.code);

    const families = await SessionFamily.find({ userId: updated?._id }).lean().exec();
    expect(families.length).toBeGreaterThan(0);
    expect(families.some((f) => f.familyId === seeded.session.tokenFamilyId)).toBe(true);
    const seededFamily = families.find((f) => f.familyId === seeded.session.tokenFamilyId);
    expect(seededFamily?.status).toBe("revoked");
    expect(families.filter((f) => f.status === "active")).toHaveLength(0);

    const sessions = await AuthSession.find({ userId: updated?._id }).lean().exec();
    expect(sessions.some((s) => String(s._id) === String(seeded.session._id))).toBe(true);
    const seededSession = sessions.find((s) => String(s._id) === String(seeded.session._id));
    expect(seededSession?.revokedAt).toBeTruthy();
    expect(sessions.filter((s) => !s.revokedAt)).toHaveLength(0);

    const oldLogin = await login(email, password);
    expect(oldLogin.status).toBe(401);
    const newLogin = await login(email, "NewCorrectHorse1!");
    expect(newLogin.status).toBe(200);

    const used = await PasswordResetToken.findOne({ userId: updated?._id }).lean().exec();
    expect(used?.usedAt).toBeTruthy();
    const completedAudit = await AuditLog.find({ action: "auth.password_reset_completed" }).lean().exec();
    expect(completedAudit.length).toBe(1);
    expect(JSON.stringify(completedAudit[0])).not.toContain(token);
  });

  it("resets password for active Google-only customer and preserves Google linkage while enabling local login", async () => {
    const { User } = await import("../modules/users/user.model");
    const { email, user } = await createGoogleOnlyCustomer({ google: { googleId: "gid-keep", email: "", emailVerified: true, linkedAt: new Date() } });
    // ensure stored email in google identity follows fixture email
    await User.updateOne({ _id: user._id }, { $set: { "google.email": email } }).exec();

    await request(app).post("/api/v1/auth/forgot-password").send({ email }).expect(200);
    const mailArg = sendMailMock.mock.calls[0]?.[0] as Record<string, string>;
    const token = new URL((mailArg.text ?? "").match(/https:\/\/[^\s]+/)![0]).searchParams.get("token")!;

    const resetRes = await request(app).post("/api/v1/auth/reset-password").send({ token, newPassword: "NewCorrectHorse1!" });
    expect(resetRes.status).toBe(200);

    const updated = await User.findById(user._id).select("+passwordHash +google").lean().exec();
    expect(updated?.google?.googleId).toBe("gid-keep");
    expect(updated?.authProviders?.sort()).toEqual(["google", "local"]);
    expect(updated?.passwordHash).toBeTruthy();

    const localLogin = await login(email, "NewCorrectHorse1!");
    expect(localLogin.status).toBe(200);
  });

  it("rejects invalid, expired, used, invalidated, and wrong-purpose tokens with same generic response", async () => {
    const { email } = await createLocalCustomer();
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { user } = await createLocalCustomer({ email: uniqueEmail("other") });
    const { sha256 } = await import("../utils/security");

    const invalid = await request(app).post("/api/v1/auth/reset-password").send({ token: "nope", newPassword: "NewCorrectHorse1!" });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("INVALID_RESET_TOKEN");
    expect(invalid.body.error.message).toBe("Reset token is invalid or has expired.");

    // expired
    await PasswordResetToken.create({ userId: user._id, tokenHash: sha256("expired-token"), purpose: "password_reset", expiresAt: new Date(Date.now() - 1000) });
    const expired = await request(app).post("/api/v1/auth/reset-password").send({ token: "expired-token", newPassword: "NewCorrectHorse1!" });
    expect(expired.status).toBe(400);
    expect(expired.body.error.message).toBe(invalid.body.error.message);

    // used
    await PasswordResetToken.create({ userId: user._id, tokenHash: sha256("used-token"), purpose: "password_reset", expiresAt: new Date(Date.now() + 60_000), usedAt: new Date() });
    const used = await request(app).post("/api/v1/auth/reset-password").send({ token: "used-token", newPassword: "NewCorrectHorse1!" });
    expect(used.status).toBe(400);
    expect(used.body.error.message).toBe(invalid.body.error.message);

    // invalidated
    await PasswordResetToken.create({ userId: user._id, tokenHash: sha256("invalidated-token"), purpose: "password_reset", expiresAt: new Date(Date.now() + 60_000), invalidatedAt: new Date() });
    const invalidated = await request(app).post("/api/v1/auth/reset-password").send({ token: "invalidated-token", newPassword: "NewCorrectHorse1!" });
    expect(invalidated.status).toBe(400);
    expect(invalidated.body.error.message).toBe(invalid.body.error.message);

    // wrong purpose
    await PasswordResetToken.create({ userId: user._id, tokenHash: sha256("invite-token"), purpose: "staff_invite", expiresAt: new Date(Date.now() + 60_000) });
    const wrongPurpose = await request(app).post("/api/v1/auth/reset-password").send({ token: "invite-token", newPassword: "NewCorrectHorse1!" });
    expect(wrongPurpose.status).toBe(400);
    expect(wrongPurpose.body.error.message).toBe(invalid.body.error.message);

    // valid token for existing user still works (control)
    await request(app).post("/api/v1/auth/forgot-password").send({ email });
    const mailArg = sendMailMock.mock.calls.at(-1)?.[0] as Record<string, string>;
    const token = new URL((mailArg.text ?? "").match(/https:\/\/[^\s]+/)![0]).searchParams.get("token")!;
    const ok = await request(app).post("/api/v1/auth/reset-password").send({ token, newPassword: "NewCorrectHorse1!" });
    expect(ok.status).toBe(200);
  });

  it("rejects reset when token owner is no longer eligible/non-customer with generic invalid-token response", async () => {
    const { User } = await import("../modules/users/user.model");
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { sha256 } = await import("../utils/security");
    const { hashPassword } = await import("../utils/password");

    const admin = await User.create({ name: "Admin", email: uniqueEmail("admin"), role: "admin", status: "active", passwordHash: await hashPassword("CorrectHorse1!"), authProviders: ["local"], isEmailVerified: true, mustChangePassword: false, failedLoginCount: 0, tokenVersion: 0 });
    await PasswordResetToken.create({ userId: admin._id, tokenHash: sha256("admin-token"), purpose: "password_reset", expiresAt: new Date(Date.now() + 60_000) });
    const res = await request(app).post("/api/v1/auth/reset-password").send({ token: "admin-token", newPassword: "NewCorrectHorse1!" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_RESET_TOKEN");
  });

  it("concurrent same-token reset allows exactly one success", async () => {
    const { email } = await createLocalCustomer();
    await request(app).post("/api/v1/auth/forgot-password").send({ email }).expect(200);
    const mailArg = sendMailMock.mock.calls[0]?.[0] as Record<string, string>;
    const token = new URL((mailArg.text ?? "").match(/https:\/\/[^\s]+/)![0]).searchParams.get("token")!;

    const [a, b] = await Promise.all([
      request(app).post("/api/v1/auth/reset-password").send({ token, newPassword: "NewCorrectHorse1!" }),
      request(app).post("/api/v1/auth/reset-password").send({ token, newPassword: "AnotherCorrectHorse1!" }),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 400]);
    const failed = [a, b].find((r) => r.status === 400)!;
    expect(failed.body.error.code).toBe("INVALID_RESET_TOKEN");

    // winning password is one of the two; assert exactly one works
    const ok1 = await login(email, "NewCorrectHorse1!");
    const ok2 = await login(email, "AnotherCorrectHorse1!");
    expect([ok1.status, ok2.status].sort()).toEqual([200, 401]);
  });

  it("reset-password validation rejects malformed payloads", async () => {
    const bad = await request(app).post("/api/v1/auth/reset-password").send({ token: "", newPassword: "short" });
    expect(bad.status).toBe(400);
    const extra = await request(app).post("/api/v1/auth/reset-password").send({ token: "t", newPassword: "CorrectHorse1!", email: "x@y.com" });
    expect(extra.status).toBe(400);
  });
});