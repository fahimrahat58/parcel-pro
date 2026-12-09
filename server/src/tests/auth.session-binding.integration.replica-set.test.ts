const replicaUri = process.env.MONGO_REPLICA_URI;

const setBaseEnv = () => {
  process.env.NODE_ENV = "test";
  process.env.PORT = "5000";
  process.env.MONGO_URI = "mongodb://127.0.0.1:27017/parcelpro_test_base";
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
};
setBaseEnv();

import request from "supertest";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const maybe = replicaUri ? describe : describe.skip;

const ensureReplicaTransactions = async () => {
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
};

const uniqueEmail = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
const getSetCookies = (res: request.Response): string[] => {
  const raw = res.headers["set-cookie"];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
};
const cookieJar = (setCookies: string[]): string[] => setCookies.map((c) => c.split(";")[0]).filter((c): c is string => Boolean(c));
const findCookieValue = (setCookies: string[], name: string): string | undefined => {
  const found = setCookies.find((c) => c.startsWith(`${name}=`));
  if (!found) return undefined;
  return found.split(";")[0]?.slice(name.length + 1);
};

maybe("P3-D session-bound access tokens + refresh/suspension races (real MongoDB replica set)", () => {
  let app: import("express").Application;
  let env: typeof import("../config").env;
  let User: typeof import("../modules/users/user.model").User;
  let AuthSession: typeof import("../modules/sessions/session.model").AuthSession;
  let SessionFamily: typeof import("../modules/sessions/session-family.model").SessionFamily;
  let SystemLock: typeof import("../modules/system/system-lock.model").SystemLock;
  let userService: typeof import("../modules/users/user.service").userService;
  let sessionService: typeof import("../modules/sessions/session.service").sessionService;
  let signAccessToken: typeof import("../utils/jwt").signAccessToken;
  let verifyAccessToken: typeof import("../utils/jwt").verifyAccessToken;

  beforeAll(async () => {
    setBaseEnv();
    ({ env } = await import("../config"));
    const appMod = await import("../app");
    const createApp = appMod.createApp;
    ({ User } = await import("../modules/users/user.model"));
    ({ AuthSession } = await import("../modules/sessions/session.model"));
    ({ SessionFamily } = await import("../modules/sessions/session-family.model"));
    ({ SystemLock } = await import("../modules/system/system-lock.model"));
    ({ userService } = await import("../modules/users/user.service"));
    ({ sessionService } = await import("../modules/sessions/session.service"));
    ({ signAccessToken, verifyAccessToken } = await import("../utils/jwt"));

    await mongoose.connect(replicaUri as string, { serverSelectionTimeoutMS: 5000 });
    const dbName = mongoose.connection.db?.databaseName;
    if (!dbName || !/test/i.test(dbName)) {
      throw new Error(`Refusing to run destructive integration tests against non-test database "${dbName ?? "unknown"}".`);
    }
    await ensureReplicaTransactions();
    app = createApp();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      AuthSession.deleteMany({}),
      SessionFamily.deleteMany({}),
      mongoose.connection.collection('auditlogs').deleteMany({}),
      SystemLock.deleteMany({}),
    ]);
  });

  const registerAndLogin = async (overrides: { email?: string; password?: string } = {}) => {
    const email = overrides.email ?? uniqueEmail("bind");
    const password = overrides.password ?? "CorrectHorse1!";
    await request(app).post("/api/v1/auth/register").set("Origin", "http://localhost:3000").send({ name: "User", email, password });
    const login = await request(app).post("/api/v1/auth/login").set("Origin", "http://localhost:3000").send({ email, password });
    expect(login.status).toBe(200);
    const cookies = getSetCookies(login);
    return {
      email,
      password,
      accessToken: login.body.data.accessToken as string,
      user: login.body.data.user as { id: string },
      jar: cookieJar(cookies),
      csrf: findCookieValue(cookies, env.CSRF_COOKIE_NAME) ?? "",
    };
  };

  it("login JWT contains correct sid and refresh JWT contains replacement sid; valid session-bound JWT works", async () => {
    const s1 = await registerAndLogin();
    const c1 = verifyAccessToken(s1.accessToken);
    expect(c1.sid).toEqual(expect.any(String));

    const refresh = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", s1.jar)
      .set("X-CSRF-Token", s1.csrf);
    expect(refresh.status).toBe(200);
    const c2 = verifyAccessToken(refresh.body.data.accessToken);
    expect(c2.sid).toEqual(expect.any(String));
    expect(c2.sid).not.toBe(c1.sid);

    const me = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${refresh.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(s1.email);
  });

  it("rejects missing/malformed sid, wrong-user session, revoked/expired session, revoked/missing family", async () => {
    const a = await registerAndLogin();
    const b = await registerAndLogin();
    const bClaims = verifyAccessToken(b.accessToken);

    const missingRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${signAccessToken({ userId: a.user.id, role: "customer", tokenVersion: 0, sessionId: "" })}`);
    expect(missingRes.status).toBe(401);
    expect(missingRes.body.error.code).toBe("ACCESS_TOKEN_INVALID");

    const malformed = (await import("jsonwebtoken")).default.sign(
      { sub: a.user.id, role: "customer", tokenVersion: 0, sid: "not-an-objectid", type: "access" },
      process.env.JWT_ACCESS_SECRET as string,
      { algorithm: "HS256", expiresIn: "15m" },
    );
    const malformedRes = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${malformed}`);
    expect(malformedRes.status).toBe(401);
    expect(malformedRes.body.error.code).toBe("SESSION_INVALID");

    const crossUser = signAccessToken({ userId: a.user.id, role: "customer", tokenVersion: 0, sessionId: bClaims.sid });
    const crossRes = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${crossUser}`);
    expect(crossRes.status).toBe(401);
    expect(crossRes.body.error.code).toBe("SESSION_INVALID");

    const aClaims = verifyAccessToken(a.accessToken);
    await sessionService.revokeSession({ sessionId: aClaims.sid, reason: "logout" });
    const revokedRes = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${a.accessToken}`);
    expect(revokedRes.status).toBe(401);
    expect(["SESSION_REVOKED", "SESSION_FAMILY_REVOKED"]).toContain(revokedRes.body.error.code);

    const c = await registerAndLogin();
    const cClaims = verifyAccessToken(c.accessToken);
    await AuthSession.updateOne({ _id: cClaims.sid }, { $set: { expiresAt: new Date(Date.now() - 1000) } }).exec();
    const expiredRes = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${c.accessToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe("SESSION_EXPIRED");

    const d = await registerAndLogin();
    const dClaims = verifyAccessToken(d.accessToken);
    const sess = await AuthSession.findById(dClaims.sid).lean().exec();
    const familyId = (sess as { tokenFamilyId: string }).tokenFamilyId;
    await SessionFamily.updateOne({ familyId }, { $set: { status: "revoked", revokedReason: "admin_action", revokedAt: new Date() } }).exec();
    const famRes = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${d.accessToken}`);
    expect(famRes.status).toBe(401);
    expect(famRes.body.error.code).toBe("SESSION_FAMILY_REVOKED");
  });

  it("individual logout immediately invalidates the old access JWT; repeated logout is safe", async () => {
    const s = await registerAndLogin();
    const before = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${s.accessToken}`);
    expect(before.status).toBe(200);

    const logout = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", s.jar)
      .set("X-CSRF-Token", s.csrf);
    expect(logout.status).toBe(200);

    const after = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${s.accessToken}`);
    expect(after.status).toBe(401);
    expect(["SESSION_REVOKED", "SESSION_FAMILY_REVOKED"]).toContain(after.body.error.code);

    const logout2 = await request(app).post("/api/v1/auth/logout").set("Origin", "http://localhost:3000");
    expect(logout2.status).toBe(200);
  });

  it("logout-all still invalidates all old access JWTs (tokenVersion) and sessions", async () => {
    const s = await registerAndLogin();
    const login2 = await request(app).post("/api/v1/auth/login").set("Origin", "http://localhost:3000").send({ email: s.email, password: s.password });
    expect(login2.status).toBe(200);
    const token2 = login2.body.data.accessToken as string;

    const out = await request(app).post("/api/v1/auth/logout-all").set("Authorization", `Bearer ${s.accessToken}`);
    expect(out.status).toBe(200);

    const me1 = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${s.accessToken}`);
    const me2 = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token2}`);
    expect(me1.status).toBe(401);
    expect(me2.status).toBe(401);
    // Session-bound auth may reject via session/family revocation (immediate) or tokenVersion invalidation; both are acceptable secure outcomes.
    expect(["ACCESS_TOKEN_INVALIDATED","SESSION_REVOKED","SESSION_FAMILY_REVOKED"]).toContain(me1.body.error.code);
    expect(["ACCESS_TOKEN_INVALIDATED","SESSION_REVOKED","SESSION_FAMILY_REVOKED"]).toContain(me2.body.error.code);
  });

  it("refresh rejects already suspended/deactivated user and issues no replacement credentials", async () => {
    for (const status of ["suspended", "deactivated"] as const) {
      await Promise.all([User.deleteMany({}), AuthSession.deleteMany({}), SessionFamily.deleteMany({}), mongoose.connection.collection("auditlogs").deleteMany({}), SystemLock.deleteMany({})]);
      const s = await registerAndLogin();
      await userService.updateAccountStatus(s.user.id, status);

      const refresh = await request(app)
        .post("/api/v1/auth/refresh")
        .set("Origin", "http://localhost:3000")
        .set("Cookie", s.jar)
        .set("X-CSRF-Token", s.csrf);
      // No replacement credentials issued. Depending on whether suspension revoked the
      // presented session first, the API may return ACCOUNT_NOT_ACTIVE or a session/family revocation.
      expect([401,403]).toContain(refresh.status);
      expect(["ACCOUNT_NOT_ACTIVE","SESSION_REVOKED","SESSION_FAMILY_REVOKED","REFRESH_TOKEN_REUSE_DETECTED"]).toContain(refresh.body.error.code);
      expect(getSetCookies(refresh).length).toBe(0);

      const activeFamilies = await SessionFamily.find({ userId: s.user.id, status: "active" }).lean().exec();
      const activeSessions = await AuthSession.find({ userId: s.user.id, revokedAt: { $exists: false } }).lean().exec();
      expect(activeFamilies).toHaveLength(0);
      expect(activeSessions).toHaveLength(0);
    }
  });

  it("concurrent suspension/deactivation races with refresh: no usable replacement after status change commits", async () => {
    for (const status of ["suspended", "deactivated"] as const) {
      await Promise.all([User.deleteMany({}), AuthSession.deleteMany({}), SessionFamily.deleteMany({}), mongoose.connection.collection("auditlogs").deleteMany({}), SystemLock.deleteMany({})]);
      const s = await registerAndLogin();
      const originalCookies = s.jar;
      const originalCsrf = s.csrf;

      const refreshReq = request(app)
        .post("/api/v1/auth/refresh")
        .set("Origin", "http://localhost:3000")
        .set("Cookie", originalCookies)
        .set("X-CSRF-Token", originalCsrf);

      const suspendReq = (async () => {
        await new Promise((r) => setTimeout(r, 5));
        return userService.updateAccountStatus(s.user.id, status);
      })();

      const [refreshRes] = await Promise.all([refreshReq, suspendReq]);

      const activeFamilies = await SessionFamily.find({ userId: s.user.id, status: "active" }).lean().exec();
      const activeSessions = await AuthSession.find({ userId: s.user.id, revokedAt: { $exists: false } }).lean().exec();
      expect(activeFamilies).toHaveLength(0);
      expect(activeSessions).toHaveLength(0);

      if (refreshRes.status === 200) {
        const me = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${refreshRes.body.data.accessToken}`);
        expect(me.status).toBe(401);
        const rotatedCookies = getSetCookies(refreshRes);
        const rotatedJar = cookieJar(rotatedCookies);
        const rotatedCsrf = findCookieValue(rotatedCookies, env.CSRF_COOKIE_NAME) ?? "";
        const reuse = await request(app)
          .post("/api/v1/auth/refresh")
          .set("Origin", "http://localhost:3000")
          .set("Cookie", rotatedJar)
          .set("X-CSRF-Token", rotatedCsrf);
        expect(reuse.status).toBe(401);
      } else {
        expect([401, 403]).toContain(refreshRes.status);
        expect(["ACCOUNT_NOT_ACTIVE", "SESSION_FAMILY_REVOKED", "SESSION_INVALID", "SESSION_REVOKED", "INVALID_CREDENTIALS", "REFRESH_TOKEN_REUSE_DETECTED"]).toContain(refreshRes.body.error.code);
        expect(getSetCookies(refreshRes).length).toBe(0);
      }
    }
  });
});






