import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";

const replicaUri = process.env.MONGO_REPLICA_URI;
const describeReplica = replicaUri ? describe : describe.skip;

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
  process.env.RATE_LIMIT_MAX = "100";
  process.env.AUTH_RATE_LIMIT_WINDOW_MS = "900000";
  process.env.AUTH_RATE_LIMIT_MAX = "100";
};

const uniqueEmail = (prefix: string) => `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2)}@example.test`;

const getCookieValue = (setCookies: string[] | string | undefined, name: string): string | undefined => {
  const arr = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  const match = arr.find((c) => c.startsWith(`${name}=`));
  if (!match) return undefined;
  return match.split(";")[0]?.slice(name.length + 1);
};

const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

describeReplica("P3-D auth (real MongoDB replica set)", () => {
  let app: import("express").Application;

  beforeAll(async () => {
    setBaseEnv();
    await mongoose.connect(replicaUri as string);
    if (!/test/i.test(mongoose.connection.name)) {
      throw new Error(
        `MONGO_REPLICA_URI must target a disposable test database (database name containing "test"); got "${mongoose.connection.name}"`,
      );
    }
    await mongoose.connection.dropDatabase();
    const { createApp } = await import("../app");
    app = createApp();
  });

  beforeEach(async () => {
    // Keep tests isolated without dropping indexes.
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  });

  it("registers a customer, rejects privileged fields, and returns generic response for duplicate email", async () => {
    const email = uniqueEmail("reg");

    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "Ayesha Rahman", email, password: "CorrectHorse1!" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      success: true,
      message: "Registration successful. You can now sign in.",
      data: null,
    });

    // Privileged fields rejected by strict validation.
    const privileged = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Bad Actor",
        email: uniqueEmail("bad"),
        password: "CorrectHorse1!",
        role: "admin",
      });
    expect(privileged.status).toBe(400);
    expect(privileged.body.error.code).toBe("VALIDATION_ERROR");

    // Duplicate email returns the same generic response.
    const dup = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "Ayesha Rahman", email, password: "CorrectHorse1!" });
    expect(dup.status).toBe(201);
    expect(dup.body).toEqual(res.body);

    const { User } = await import("../modules/users/user.model");
    const users = await User.find({ email }).lean().exec();
    expect(users).toHaveLength(1);
    expect(users[0]?.role).toBe("customer");
    expect(users[0]?.status).toBe("active");
    // passwordHash must never be returned by default queries.
    expect((users[0] as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it("logs in an active customer and sets refresh+csrf cookies; access token works for /me and is safe", async () => {
    const email = uniqueEmail("login");
    const password = "CorrectHorse1!";
    await request(app).post("/api/v1/auth/register").send({ name: "Login User", email, password }).expect(201);

    const login = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    expect(login.body.success).toBe(true);
    expect(login.body.data.tokenType).toBe("Bearer");
    expect(login.body.data.expiresInSeconds).toBe(900);
    expect(login.body.data.accessToken).toEqual(expect.any(String));

    const setCookies = login.headers["set-cookie"];
    const refresh = getCookieValue(setCookies, "pp_refresh");
    const csrf = getCookieValue(setCookies, "pp_csrf");
    expect(refresh).toBeTruthy();
    expect(csrf).toBeTruthy();
    // Refresh cookie must be HttpOnly and scoped to /api/v1/auth.
    const refreshHeader = (Array.isArray(setCookies) ? setCookies : [setCookies]).find((c: string) => c.startsWith("pp_refresh="));
    expect(refreshHeader).toContain("HttpOnly");
    expect(refreshHeader).toContain("Path=/api/v1/auth");
    // Raw refresh token must never appear in JSON body.
    expect(JSON.stringify(login.body)).not.toContain(refresh);

    const me = await request(app).get("/api/v1/auth/me").set(authHeader(login.body.data.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.data.user).toMatchObject({
      email,
      role: "customer",
      status: "active",
      name: "Login User",
    });
    expect(me.body.data.user).not.toHaveProperty("passwordHash");
    expect(me.body.data.user).not.toHaveProperty("google");
    expect(me.body.data.user).not.toHaveProperty("tokenVersion");
    expect(me.body.data.user).not.toHaveProperty("branchId");
    expect(me.body.data.user).not.toHaveProperty("failedLoginCount");
  });
  it("rejects invalid credentials generically and locks after repeated failures", async () => {
    const email = uniqueEmail("lock");
    const password = "CorrectHorse1!";
    await request(app).post("/api/v1/auth/register").send({ name: "Lock User", email, password }).expect(201);

    const bad = await request(app).post("/api/v1/auth/login").send({ email, password: "WrongPassword1!" });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(bad.body.error.message).toBe("Invalid email or password");

    // Unknown email gets same generic response.
    const unknown = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: uniqueEmail("nobody"), password: "WrongPassword1!" });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error).toMatchObject({ code: "INVALID_CREDENTIALS", message: "Invalid email or password" });

    // Exhaust lockout attempts (5 total). The 5th failed attempt locks the account.
    for (let i = 0; i < 4; i++) {
      await request(app).post("/api/v1/auth/login").send({ email, password: "WrongPassword1!" }).expect(401);
    }
    // Now locked: even correct password fails generically (no account-state oracle).
    const locked = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(locked.status).toBe(401);
    expect(locked.body.error.code).toBe("INVALID_CREDENTIALS");

    const { User } = await import("../modules/users/user.model");
    const stored = await User.findOne({ email }).select("+passwordHash failedLoginCount lockUntil").lean().exec();
    expect(stored?.failedLoginCount).toBeGreaterThanOrEqual(5);
    expect(stored?.lockUntil).toBeInstanceOf(Date);
  });

  it("rejects suspended and deactivated customers at login", async () => {
    const { User } = await import("../modules/users/user.model");
    const { hashPassword } = await import("../utils/password");

    const suspendedEmail = uniqueEmail("suspended");
    const deactivatedEmail = uniqueEmail("deactivated");
    const password = "CorrectHorse1!";
    const passwordHash = await hashPassword(password);

    await User.create({
      name: "Suspended",
      email: suspendedEmail,
      role: "customer",
      status: "suspended",
      passwordHash,
      authProviders: ["local"],
      isEmailVerified: true,
      failedLoginCount: 0,
      tokenVersion: 0,
    });
    await User.create({
      name: "Deactivated",
      email: deactivatedEmail,
      role: "customer",
      status: "deactivated",
      passwordHash,
      authProviders: ["local"],
      isEmailVerified: true,
      failedLoginCount: 0,
      tokenVersion: 0,
    });

    const s = await request(app).post("/api/v1/auth/login").send({ email: suspendedEmail, password });
    expect(s.status).toBe(403);
    expect(s.body.error.code).toBe("ACCOUNT_NOT_ACTIVE");

    const d = await request(app).post("/api/v1/auth/login").send({ email: deactivatedEmail, password });
    expect(d.status).toBe(403);
    expect(d.body.error.code).toBe("ACCOUNT_NOT_ACTIVE");
  });
  it("rejects non-customer (privileged) accounts at customer login with generic credentials error", async () => {
    const { User } = await import("../modules/users/user.model");
    const { hashPassword } = await import("../utils/password");
    const email = uniqueEmail("admin");
    const password = "CorrectHorse1!";
    await User.create({
      name: "Admin",
      email,
      role: "admin",
      status: "active",
      passwordHash: await hashPassword(password),
      authProviders: ["local"],
      isEmailVerified: true,
      failedLoginCount: 0,
      tokenVersion: 0,
    });

    const res = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rotates refresh session, issues new cookies/tokens, and rejects missing Origin/CSRF", async () => {
    const email = uniqueEmail("refresh");
    const password = "CorrectHorse1!";
    await request(app).post("/api/v1/auth/register").send({ name: "Refresh User", email, password }).expect(201);
    const login = await request(app).post("/api/v1/auth/login").send({ email, password }).expect(200);

    const refreshCookie = getCookieValue(login.headers["set-cookie"], "pp_refresh");
    const csrfCookie = getCookieValue(login.headers["set-cookie"], "pp_csrf");
    expect(refreshCookie).toBeTruthy();
    expect(csrfCookie).toBeTruthy();

    // Missing Origin rejected.
    const noOrigin = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", [`pp_refresh=${refreshCookie}`, `pp_csrf=${csrfCookie}`])
      .set("X-CSRF-Token", csrfCookie!);
    expect(noOrigin.status).toBe(403);
    expect(noOrigin.body.error.code).toBe("INVALID_ORIGIN");

    // Wrong CSRF rejected.
    const badCsrf = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", [`pp_refresh=${refreshCookie}`, `pp_csrf=${csrfCookie}`])
      .set("X-CSRF-Token", "wrong-token");
    expect(badCsrf.status).toBe(403);
    expect(badCsrf.body.error.code).toBe("CSRF_INVALID");

    // Successful rotation.
    const refreshed = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", [`pp_refresh=${refreshCookie}`, `pp_csrf=${csrfCookie}`])
      .set("X-CSRF-Token", csrfCookie!);

    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.accessToken).toEqual(expect.any(String));
    const rotatedRefresh = getCookieValue(refreshed.headers["set-cookie"], "pp_refresh");
    const rotatedCsrf = getCookieValue(refreshed.headers["set-cookie"], "pp_csrf");
    expect(rotatedRefresh).toBeTruthy();
    expect(rotatedRefresh).not.toBe(refreshCookie);
    expect(rotatedCsrf).toBeTruthy();

    // New access token works.
    const me = await request(app).get("/api/v1/auth/me").set(authHeader(refreshed.body.data.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(email);

    // Old refresh token is now replayed -> rejected and family revoked.
    const replay = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", [`pp_refresh=${refreshCookie}`, `pp_csrf=${csrfCookie}`])
      .set("X-CSRF-Token", csrfCookie!);
    expect(replay.status).toBe(401);
    expect(["REFRESH_TOKEN_REUSE_DETECTED", "SESSION_FAMILY_REVOKED"]).toContain(replay.body.error.code);

    // The rotated (previously-current) token is also unusable because family was revoked.
    const afterReplay = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", [`pp_refresh=${rotatedRefresh}`, `pp_csrf=${rotatedCsrf}`])
      .set("X-CSRF-Token", rotatedCsrf!);
    expect(afterReplay.status).toBe(401);
  });

  it("rejects expired refresh session", async () => {
    const email = uniqueEmail("expired");
    const password = "CorrectHorse1!";
    await request(app).post("/api/v1/auth/register").send({ name: "Expired User", email, password }).expect(201);
    const login = await request(app).post("/api/v1/auth/login").send({ email, password }).expect(200);

    const refreshCookie = getCookieValue(login.headers["set-cookie"], "pp_refresh");
    const csrfCookie = getCookieValue(login.headers["set-cookie"], "pp_csrf");

    // Force-expire the session in DB.
    const { AuthSession } = await import("../modules/sessions/session.model");
    await AuthSession.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 60_000) } }).exec();

    const res = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", [`pp_refresh=${refreshCookie}`, `pp_csrf=${csrfCookie}`])
      .set("X-CSRF-Token", csrfCookie!);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_EXPIRED");
  });
  it("logout revokes the session and is safe to repeat; logout requires Origin/CSRF when cookie present", async () => {
    const email = uniqueEmail("logout");
    const password = "CorrectHorse1!";
    await request(app).post("/api/v1/auth/register").send({ name: "Logout User", email, password }).expect(201);
    const login = await request(app).post("/api/v1/auth/login").send({ email, password }).expect(200);

    const refreshCookie = getCookieValue(login.headers["set-cookie"], "pp_refresh");
    const csrfCookie = getCookieValue(login.headers["set-cookie"], "pp_csrf");

    // Missing Origin.
    const badOrigin = await request(app)
      .post("/api/v1/auth/logout")
      .set("Cookie", [`pp_refresh=${refreshCookie}`, `pp_csrf=${csrfCookie}`])
      .set("X-CSRF-Token", csrfCookie!);
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.body.error.code).toBe("INVALID_ORIGIN");

    // Missing/wrong CSRF.
    const badCsrf = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", [`pp_refresh=${refreshCookie}`, `pp_csrf=${csrfCookie}`]);
    expect(badCsrf.status).toBe(403);
    expect(badCsrf.body.error.code).toBe("CSRF_INVALID");

    const ok = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", [`pp_refresh=${refreshCookie}`, `pp_csrf=${csrfCookie}`])
      .set("X-CSRF-Token", csrfCookie!);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ success: true, data: null });

    // Refresh cookie is cleared (expired) in response.
    const setCookieHeader = ok.headers["set-cookie"];
    const cleared = (Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader]).find((c: string | undefined) => (c ?? '').startsWith("pp_refresh="));
    expect(cleared).toBeTruthy();
    expect(cleared).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);

    // Repeat logout with no cookie is safe/idempotent.
    const again = await request(app).post("/api/v1/auth/logout").set("Origin", "http://localhost:3000");
    expect(again.status).toBe(200);

    // Revoked refresh token cannot be used.
    const refreshAttempt = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", [`pp_refresh=${refreshCookie}`, `pp_csrf=${csrfCookie}`])
      .set("X-CSRF-Token", csrfCookie!);
    expect(refreshAttempt.status).toBe(401);
  });

  it("logout-all revokes all sessions and invalidates existing access tokens; clears cookies", async () => {
    const email = uniqueEmail("logoutall");
    const password = "CorrectHorse1!";
    await request(app).post("/api/v1/auth/register").send({ name: "All User", email, password }).expect(201);

    const loginA = await request(app).post("/api/v1/auth/login").send({ email, password }).expect(200);
    const loginB = await request(app).post("/api/v1/auth/login").send({ email, password }).expect(200);

    const tokenA = loginA.body.data.accessToken as string;
    const tokenB = loginB.body.data.accessToken as string;
    const refreshA = getCookieValue(loginA.headers["set-cookie"], "pp_refresh");
    const csrfA = getCookieValue(loginA.headers["set-cookie"], "pp_csrf");

    // Both access tokens valid before logout-all.
    await request(app).get("/api/v1/auth/me").set(authHeader(tokenA)).expect(200);
    await request(app).get("/api/v1/auth/me").set(authHeader(tokenB)).expect(200);

    const res = await request(app).post("/api/v1/auth/logout-all").set(authHeader(tokenA));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, data: null });

    // Both access tokens are now invalidated. Session-bound auth may reject via
    // revoked session/family (immediate) or tokenVersion invalidation; both are secure.
    const meA = await request(app).get("/api/v1/auth/me").set(authHeader(tokenA));
    expect(meA.status).toBe(401);
    expect(["ACCESS_TOKEN_INVALIDATED", "SESSION_REVOKED", "SESSION_FAMILY_REVOKED"]).toContain(meA.body.error.code);

    const meB = await request(app).get("/api/v1/auth/me").set(authHeader(tokenB));
    expect(meB.status).toBe(401);
    expect(["ACCESS_TOKEN_INVALIDATED", "SESSION_REVOKED", "SESSION_FAMILY_REVOKED"]).toContain(meB.body.error.code);

    // Refresh session also revoked.
    const refreshAttempt = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", [`pp_refresh=${refreshA}`, `pp_csrf=${csrfA}`])
      .set("X-CSRF-Token", csrfA!);
    expect(refreshAttempt.status).toBe(401);
  });

  it("requires auth for logout-all and /me", async () => {
    const noAuthLogout = await request(app).post("/api/v1/auth/logout-all");
    expect(noAuthLogout.status).toBe(401);
    expect(noAuthLogout.body.error.code).toBe("AUTH_REQUIRED");

    const noAuthMe = await request(app).get("/api/v1/auth/me");
    expect(noAuthMe.status).toBe(401);
    expect(noAuthMe.body.error.code).toBe("AUTH_REQUIRED");
  });

});




