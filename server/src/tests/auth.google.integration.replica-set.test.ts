import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import type { Application } from "express";

declare global {
  var __parcelproVerifyGoogleIdToken:
    | ((input: { idToken: string; audience: string }) => Promise<{ getPayload(): Record<string, unknown> | undefined }>)
    | undefined;
}

const replicaUri = process.env.MONGO_REPLICA_URI;
const describeReplica = replicaUri ? describe : describe.skip;

const GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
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
  process.env.PASSWORD_RESET_URL_BASE = "http://localhost:3000/reset-password";
  process.env.RATE_LIMIT_WINDOW_MS = "900000";
  process.env.RATE_LIMIT_MAX = "1000";
  process.env.AUTH_RATE_LIMIT_WINDOW_MS = "900000";
  process.env.AUTH_RATE_LIMIT_MAX = "1000";
  process.env.GOOGLE_CLIENT_ID = GOOGLE_CLIENT_ID;
};

const clearDb = async () => {
  if (mongoose.connection.readyState !== 1) return;
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    const collection = collections[key];
    if (collection) await collection.deleteMany({});
  }
};

const cookieValue = (setCookie: unknown, name: string): string | undefined => {
  const arr = Array.isArray(setCookie) ? setCookie : typeof setCookie === "string" ? [setCookie] : [];
  const prefix = `${name}=`;
  for (const item of arr) {
    if (typeof item !== "string" || !item.startsWith(prefix)) continue;
    return item.slice(prefix.length).split(";")[0];
  }
  return undefined;
};
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const ORIGIN = "http://localhost:3000";

const validPayload = (overrides: Record<string, unknown> = {}) => ({
  sub: "google-sub-1",
  email: "google.user@example.com",
  email_verified: true,
  iss: "https://accounts.google.com",
  aud: GOOGLE_CLIENT_ID,
  ...overrides,
});

const setVerifier = (payload: Record<string, unknown> | "throw" | "expired" | "bad-signature") => {
  globalThis.__parcelproVerifyGoogleIdToken = async (input) => {
    if (input.audience !== GOOGLE_CLIENT_ID) throw new Error("Wrong recipient");
    if (payload === "throw" || payload === "bad-signature") throw new Error("invalid signature");
    if (payload === "expired") throw new Error("Token used too late");
    return { getPayload: () => payload };
  };
};

describeReplica("P3-F Google auth (real MongoDB replica set)", () => {
  let app: Application;

  beforeAll(async () => {
    setBaseEnv();
    vi.resetModules();
    Reflect.deleteProperty(globalThis, '__parcelproVerifyGoogleIdToken');
    const { createApp } = await import("../app");
    const { connectDatabase } = await import("../database/connect");
    app = createApp();
    await connectDatabase();
  });

  beforeEach(async () => {
    setBaseEnv();
    Reflect.deleteProperty(globalThis, '__parcelproVerifyGoogleIdToken');
    await clearDb();
  });

  afterAll(async () => {
    await clearDb();
    const { disconnectDatabase } = await import("../database/connect");
    await disconnectDatabase();
    Reflect.deleteProperty(globalThis, '__parcelproVerifyGoogleIdToken');
  });

  it("rejects when GOOGLE_CLIENT_ID is missing (fail closed, no session)", async () => {
    const { env } = await import("../config");
    const mutableEnv = env as unknown as { GOOGLE_CLIENT_ID?: string | undefined };
    const prev = mutableEnv.GOOGLE_CLIENT_ID;
    mutableEnv.GOOGLE_CLIENT_ID = undefined;
    try {
      setVerifier(validPayload());
      const res = await request(app).post("/api/v1/auth/google").send({ idToken: "valid-token" });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("GOOGLE_AUTH_NOT_CONFIGURED");
      const { AuthSession } = await import("../modules/sessions/session.model");
      expect(await AuthSession.countDocuments({})).toBe(0);
    } finally {
      if (prev === undefined) {
        Reflect.deleteProperty(mutableEnv, "GOOGLE_CLIENT_ID");
      } else {
        mutableEnv.GOOGLE_CLIENT_ID = prev;
      }
    }
  });

  it("rejects invalid/expired/wrong issuer/missing claims/unverified email with generic error and no session", async () => {
    const cases: Array<Record<string, unknown> | "bad-signature" | "expired"> = [
      "bad-signature",
      "expired",
      validPayload({ iss: "https://evil.example" }),
      validPayload({ sub: "" }),
      validPayload({ email: "" }),
      validPayload({ email_verified: false }),
      validPayload({ email_verified: "true" }),
    ];
    for (const c of cases) {
      await clearDb();
      const rawIdToken = "sensitive-google-id-token-should-not-leak";
      setVerifier(c);
      const res = await request(app).post("/api/v1/auth/google").send({ idToken: rawIdToken });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("GOOGLE_AUTH_INVALID");
      expect(res.body.error.message).toBe("Google authentication failed");
      // Must not leak actual credentials/tokens/cookies/secrets or internal stack/paths.
      const body = JSON.stringify(res.body);
      expect(body).not.toContain(rawIdToken);
      expect(body).not.toContain("pp_refresh");
      expect(body).not.toContain("pp_csrf");
      expect(body).not.toContain("refreshToken");
      expect(body).not.toContain("accessToken");
      expect(body).not.toContain("Bearer ");
      expect(body.toLowerCase()).not.toContain("google-id-token.ts");
      expect(body).not.toContain("at verifyGoogleIdToken");
      expect(res.body).not.toHaveProperty("stack");
      expect(res.headers["set-cookie"]).toBeUndefined();
      const { AuthSession } = await import("../modules/sessions/session.model");
      expect(await AuthSession.countDocuments({})).toBe(0);
    }
  });

  it("rejects invalid request shape and client role/branch manipulation", async () => {
    setVerifier(validPayload());
    const missing = await request(app).post("/api/v1/auth/google").send({});
    expect(missing.status).toBe(400);
    const extra = await request(app).post("/api/v1/auth/google").send({ idToken: "x", role: "admin", branchId: "65f1f2f3f4f5f6f7f8f9f0a1" });
    expect(extra.status).toBe(400);
  });

  it("creates a new active Google customer (no password), issues session/JWT+cookies, and does not leak raw token", async () => {
    const { User } = await import("../modules/users/user.model");
    const { verifyAccessToken } = await import("../utils/jwt");
    const rawToken = "google-id-token-secret-value";
    setVerifier(validPayload({ sub: "sub-new", email: "New.Customer@Example.com" }));

    const res = await request(app).post("/api/v1/auth/google").send({ idToken: rawToken });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.tokenType).toBe("Bearer");
    expect(res.body.data.user).toMatchObject({ email: "new.customer@example.com", role: "customer", status: "active", isEmailVerified: true });
    expect(res.body.data.user.authProviders).toContain("google");
    expect(res.body.data.user).not.toHaveProperty("passwordHash");
    expect(res.body.data.user).not.toHaveProperty("google");
    expect(res.body.data.user).not.toHaveProperty("tokenVersion");
    expect(JSON.stringify(res.body)).not.toContain(rawToken);

    const refresh = cookieValue(res.headers["set-cookie"], "pp_refresh");
    const csrf = cookieValue(res.headers["set-cookie"], "pp_csrf");
    expect(refresh).toBeTruthy();
    expect(csrf).toBeTruthy();

    const claims = verifyAccessToken(res.body.data.accessToken);
    expect(claims.role).toBe("customer");
    expect(claims.sid).toBeTruthy();

    const dbUser = await User.findOne({ email: "new.customer@example.com" }).select("+passwordHash +google").lean().exec();
    expect(dbUser).toBeTruthy();
    expect(dbUser?.role).toBe("customer");
    expect(dbUser?.status).toBe("active");
    expect(dbUser?.passwordHash).toBeUndefined();
    expect(dbUser?.authProviders).toEqual(["google"]);
    expect(dbUser?.isEmailVerified).toBe(true);
    expect(dbUser?.google?.googleId).toBe("sub-new");

    const me = await request(app).get("/api/v1/auth/me").set(auth(res.body.data.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe("new.customer@example.com");
  });

  it("authenticates an existing linked Google customer without creating duplicates", async () => {
    const { User } = await import("../modules/users/user.model");
    setVerifier(validPayload({ sub: "sub-linked", email: "linked@example.com" }));
    const first = await request(app).post("/api/v1/auth/google").send({ idToken: "t1" });
    expect(first.status).toBe(200);
    const second = await request(app).post("/api/v1/auth/google").send({ idToken: "t2" });
    expect(second.status).toBe(200);
    expect(await User.countDocuments({ email: "linked@example.com" })).toBe(1);
    const user = await User.findOne({ email: "linked@example.com" }).select("+google").lean().exec();
    expect(user?.google?.googleId).toBe("sub-linked");
  });

  it("safely links an existing active local customer by verified email (preserves password and profile)", async () => {
    const { User } = await import("../modules/users/user.model");
    const { hashPassword, verifyPassword } = await import("../utils/password");

    const password = "CorrectHorse1!";
    const passwordHash = await hashPassword(password);
    const local = await User.create({
      name: "Local Name",
      email: "local@example.com",
      phone: "+15555550123",
      role: "customer",
      status: "active",
      passwordHash,
      authProviders: ["local"],
      isEmailVerified: false,
      mustChangePassword: false,
      failedLoginCount: 0,
      tokenVersion: 0,
    });

    setVerifier(validPayload({ sub: "sub-link-local", email: "local@example.com" }));
    const res = await request(app).post("/api/v1/auth/google").send({ idToken: "t" });
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe("customer");

    const updated = await User.findById(local._id).select("+passwordHash +google").lean().exec();
    expect(updated?.name).toBe("Local Name");
    expect(updated?.phone).toBe("+15555550123");
    expect(updated?.role).toBe("customer");
    expect(updated?.status).toBe("active");
    expect(updated?.authProviders?.sort()).toEqual(["google", "local"]);
    expect(updated?.google?.googleId).toBe("sub-link-local");
    expect(updated?.isEmailVerified).toBe(true);
    expect(await verifyPassword(updated?.passwordHash, password)).toBe(true);

    // Existing local password login still works after linking.
    const localLogin = await request(app).post("/api/v1/auth/login").send({ email: "local@example.com", password });
    expect(localLogin.status).toBe(200);
  });

  it("rejects admin/operator same-email Google login without linking or privilege change", async () => {
    const { User } = await import("../modules/users/user.model");
    const { hashPassword } = await import("../utils/password");
    const passwordHash = await hashPassword("AdminPass123!");

    const admin = await User.create({ name: "Admin", email: "admin@example.com", role: "admin", status: "active", passwordHash, authProviders: ["local"], isEmailVerified: true, failedLoginCount: 0, tokenVersion: 0, mustChangePassword: false });
    const operator = await User.create({ name: "Operator", email: "operator@example.com", role: "operator", status: "active", passwordHash, authProviders: ["local"], isEmailVerified: true, failedLoginCount: 0, tokenVersion: 0, mustChangePassword: false, branchId: new mongoose.Types.ObjectId() });

    setVerifier(validPayload({ sub: "sub-admin", email: "admin@example.com" }));
    const adminRes = await request(app).post("/api/v1/auth/google").send({ idToken: "t" });
    expect(adminRes.status).toBe(401);
    expect(adminRes.body.error.code).toBe("GOOGLE_AUTH_INVALID");
    expect(adminRes.headers["set-cookie"]).toBeUndefined();

    setVerifier(validPayload({ sub: "sub-op", email: "operator@example.com" }));
    const opRes = await request(app).post("/api/v1/auth/google").send({ idToken: "t" });
    expect(opRes.status).toBe(401);
    expect(opRes.body.error.code).toBe("GOOGLE_AUTH_INVALID");

    const adminAfter = await User.findById(admin._id).select("+google").lean().exec();
    const opAfter = await User.findById(operator._id).select("+google").lean().exec();
    expect(adminAfter?.role).toBe("admin");
    expect(adminAfter?.google?.googleId).toBeUndefined();
    expect(opAfter?.role).toBe("operator");
    expect(opAfter?.branchId?.toString()).toBe(operator.branchId?.toString());
    expect(opAfter?.google?.googleId).toBeUndefined();
  });

  it("rejects suspended/deactivated customers (linked or email match) without reactivation/session", async () => {
    const { User } = await import("../modules/users/user.model");
    const { hashPassword } = await import("../utils/password");
    const passwordHash = await hashPassword("CorrectHorse1!");

    await User.create({ name: "Suspended", email: "suspended@example.com", role: "customer", status: "suspended", passwordHash, authProviders: ["local"], isEmailVerified: true, failedLoginCount: 0, tokenVersion: 0, mustChangePassword: false });
    await User.create({ name: "Deactivated", email: "deactivated@example.com", role: "customer", status: "deactivated", passwordHash, authProviders: ["local", "google"], google: { googleId: "sub-deact", email: "deactivated@example.com", emailVerified: true, linkedAt: new Date() }, isEmailVerified: true, failedLoginCount: 0, tokenVersion: 0, mustChangePassword: false });

    setVerifier(validPayload({ sub: "sub-susp", email: "suspended@example.com" }));
    const s = await request(app).post("/api/v1/auth/google").send({ idToken: "t" });
    expect(s.status).toBe(401);
    expect(s.headers["set-cookie"]).toBeUndefined();

    setVerifier(validPayload({ sub: "sub-deact", email: "deactivated@example.com" }));
    const d = await request(app).post("/api/v1/auth/google").send({ idToken: "t" });
    expect(d.status).toBe(401);
    expect(d.headers["set-cookie"]).toBeUndefined();

    const suspended = await User.findOne({ email: "suspended@example.com" }).select("+google").lean().exec();
    const deactivated = await User.findOne({ email: "deactivated@example.com" }).lean().exec();
    expect(suspended?.status).toBe("suspended");
    expect(suspended?.google?.googleId).toBeUndefined();
    expect(deactivated?.status).toBe("deactivated");
  });

  it("rejects conflicting Google identity (subject already linked to another account) without merge/overwrite", async () => {
    const { User } = await import("../modules/users/user.model");

    await User.create({ name: "User A", email: "a@example.com", role: "customer", status: "active", authProviders: ["google"], google: { googleId: "sub-a", email: "a@example.com", emailVerified: true, linkedAt: new Date() }, isEmailVerified: true, failedLoginCount: 0, tokenVersion: 0, mustChangePassword: false });
    await User.create({ name: "User B", email: "b@example.com", role: "customer", status: "active", authProviders: ["local"], passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$ZmFrZXNhbHQxMjM0NTY3OA$ZmFrZWhhc2gxMjM0NTY3ODkwMTIzNDU2Nzg5MDEyMzQ", isEmailVerified: true, failedLoginCount: 0, tokenVersion: 0, mustChangePassword: false });

    // Subject belongs to A but verified email belongs to B -> conflict.
    setVerifier(validPayload({ sub: "sub-a", email: "b@example.com" }));
    const res = await request(app).post("/api/v1/auth/google").send({ idToken: "t" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("GOOGLE_AUTH_INVALID");

    const a = await User.findOne({ email: "a@example.com" }).select("+google").lean().exec();
    const b = await User.findOne({ email: "b@example.com" }).select("+google").lean().exec();
    expect(a?.google?.googleId).toBe("sub-a");
    expect(b?.google?.googleId).toBeUndefined();
    expect(await User.countDocuments({})).toBe(2);
  });

  it("rejects when email account is already linked to a different Google subject", async () => {
    const { User } = await import("../modules/users/user.model");
    await User.create({ name: "Linked", email: "linked2@example.com", role: "customer", status: "active", authProviders: ["local", "google"], passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$ZmFrZXNhbHQxMjM0NTY3OA$ZmFrZWhhc2gxMjM0NTY3ODkwMTIzNDU2Nzg5MDEyMzQ", google: { googleId: "sub-original", email: "linked2@example.com", emailVerified: true, linkedAt: new Date() }, isEmailVerified: true, failedLoginCount: 0, tokenVersion: 0, mustChangePassword: false });

    setVerifier(validPayload({ sub: "sub-different", email: "linked2@example.com" }));
    const res = await request(app).post("/api/v1/auth/google").send({ idToken: "t" });
    expect(res.status).toBe(401);
    const user = await User.findOne({ email: "linked2@example.com" }).select("+google").lean().exec();
    expect(user?.google?.googleId).toBe("sub-original");
  });

  it("concurrent first-time Google logins for same new identity create one user and no conflicting duplicate", async () => {
    const { User } = await import("../modules/users/user.model");
    setVerifier(validPayload({ sub: "sub-race", email: "race@example.com" }));

    const [r1, r2] = await Promise.all([
      request(app).post("/api/v1/auth/google").send({ idToken: "t" }),
      request(app).post("/api/v1/auth/google").send({ idToken: "t" }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    // One request may win create; the other may succeed via safe reconciliation or be rejected safely.
    expect(statuses.every((s) => s === 200 || s === 401)).toBe(true);
    expect(statuses).toContain(200);

    const users = await User.find({ email: "race@example.com" }).select("+google").lean().exec();
    expect(users).toHaveLength(1);
    expect(users[0]?.google?.googleId).toBe("sub-race");
    expect(users[0]?.role).toBe("customer");
  });

  it("concurrent Google linking for same local account does not duplicate or corrupt identity", async () => {
    const { User } = await import("../modules/users/user.model");
    const { hashPassword, verifyPassword } = await import("../utils/password");
    const password = "CorrectHorse1!";
    await User.create({ name: "Race Local", email: "racelink@example.com", role: "customer", status: "active", passwordHash: await hashPassword(password), authProviders: ["local"], isEmailVerified: true, failedLoginCount: 0, tokenVersion: 0, mustChangePassword: false });

    setVerifier(validPayload({ sub: "sub-race-link", email: "racelink@example.com" }));
    const [r1, r2] = await Promise.all([
      request(app).post("/api/v1/auth/google").send({ idToken: "t" }),
      request(app).post("/api/v1/auth/google").send({ idToken: "t" }),
    ]);

    expect([r1.status, r2.status].every((s) => s === 200 || s === 401)).toBe(true);
    expect([r1.status, r2.status]).toContain(200);
    const user = await User.findOne({ email: "racelink@example.com" }).select("+google +passwordHash").lean().exec();
    expect(user?.google?.googleId).toBe("sub-race-link");
    expect(user?.authProviders?.sort()).toEqual(["google", "local"]);
    expect(user?.passwordHash).toBeTruthy();
    expect(await verifyPassword(user?.passwordHash, password)).toBe(true);

    // Existing local password login still works after concurrent Google linking.
    const localLogin = await request(app).post("/api/v1/auth/login").send({ email: "racelink@example.com", password });
    expect(localLogin.status).toBe(200);
  });

  it("Google login session supports refresh rotation and logout/logout-all invalidation", async () => {
    const { AuthSession } = await import("../modules/sessions/session.model");
    setVerifier(validPayload({ sub: "sub-session", email: "session@example.com" }));

    const login = await request(app).post("/api/v1/auth/google").send({ idToken: "t" });
    expect(login.status).toBe(200);
    const refresh = cookieValue(login.headers["set-cookie"], "pp_refresh");
    const csrf = cookieValue(login.headers["set-cookie"], "pp_csrf");
    expect(refresh).toBeTruthy();
    expect(csrf).toBeTruthy();

    const refreshed = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${refresh}`, `pp_csrf=${csrf}`])
      .set("X-CSRF-Token", csrf as string)
      .send({});
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.user.role).toBe("customer");

    const refresh2 = cookieValue(refreshed.headers["set-cookie"], "pp_refresh");
    const csrf2 = cookieValue(refreshed.headers["set-cookie"], "pp_csrf");
    const access2 = refreshed.body.data.accessToken as string;

    const logout = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${refresh2}`, `pp_csrf=${csrf2}`])
      .set("X-CSRF-Token", csrf2 as string)
      .send({});
    expect(logout.status).toBe(200);

    const meAfterLogout = await request(app).get("/api/v1/auth/me").set(auth(access2));
    expect(meAfterLogout.status).toBe(401);

    const login2 = await request(app).post("/api/v1/auth/google").send({ idToken: "t" });
    expect(login2.status).toBe(200);
    const access3 = login2.body.data.accessToken as string;
    const logoutAll = await request(app)
      .post("/api/v1/auth/logout-all")
      .set("Origin", ORIGIN)
      .set(auth(access3))
      .send({});
    expect(logoutAll.status).toBe(200);
    const meAfterLogoutAll = await request(app).get("/api/v1/auth/me").set(auth(access3));
    expect(meAfterLogoutAll.status).toBe(401);

    const sessions = await AuthSession.find({}).lean().exec();
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((s) => Boolean(s.revokedAt))).toBe(true);
  });
});


