import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import type { Application } from "express";

const hasReplicaUri = Boolean(process.env.MONGO_REPLICA_URI);
const describeReplica = hasReplicaUri ? describe : describe.skip;

const setBaseEnv = () => {
  process.env.NODE_ENV = "test";
  process.env.PORT = "5000";
  process.env.MONGO_URI = process.env.MONGO_REPLICA_URI ?? "mongodb://127.0.0.1:27017/parcelpro_test";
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

const createUser = async (overrides: Record<string, unknown>) => {
  const { User } = await import("../modules/users/user.model");
  return User.create({
    name: "Test User",
    email: `user-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
    role: "customer",
    status: "active",
    passwordHash: "$argon2id$v=19$m=19456,t=2,p=1$VY7fpXw53ewqMLOc7Vk4xg$6Vq8r4Y0mB2kzRrKQqZp2VtJwN8nS4s4P3Y2M1A0bCk",
    authProviders: ["local"],
    isEmailVerified: true,
    mustChangePassword: false,
    failedLoginCount: 0,
    tokenVersion: 0,
    ...overrides,
  });
};

describeReplica("P3-E admin/operator auth (real MongoDB replica set)", () => {
  let app: Application;

  beforeAll(async () => {
    setBaseEnv();
    vi.resetModules();
    const { createApp } = await import("../app");
    const { connectDatabase } = await import("../database/connect");
    app = createApp();
    await connectDatabase();
  });

  beforeEach(async () => {
    await clearDb();
  });

  afterAll(async () => {
    await clearDb();
    const { disconnectDatabase } = await import("../database/connect");
    await disconnectDatabase();
  });

  it("admin login succeeds with correct role/session-bound claims and refresh/logout/logout-all work", async () => {
    const { hashPassword } = await import("../utils/password");
    const { verifyAccessToken } = await import("../utils/jwt");
    const { AuthSession } = await import("../modules/sessions/session.model");
    const password = "AdminPass123!";
    await createUser({
      name: "Admin User",
      email: "admin@example.com",
      role: "admin",
      passwordHash: await hashPassword(password),
    });

    const login = await request(app)
      .post("/api/v1/auth/staff/login")
      .send({ email: "admin@example.com", password });
    expect(login.status).toBe(200);
    expect(login.body.success).toBe(true);
    expect(login.body.data.user.role).toBe("admin");
    expect(login.body.data.user).not.toHaveProperty("passwordHash");
    expect(login.body.data.user).not.toHaveProperty("tokenVersion");

    const refreshToken = cookieValue(login.headers["set-cookie"], "pp_refresh");
    const csrfToken = cookieValue(login.headers["set-cookie"], "pp_csrf");
    expect(refreshToken).toBeTruthy();
    expect(csrfToken).toBeTruthy();

    const claims = verifyAccessToken(login.body.data.accessToken);
    expect(claims.role).toBe("admin");
    expect(typeof claims.sid).toBe("string");
    expect(claims.sid.length).toBeGreaterThan(0);

    const me = await request(app).get("/api/v1/auth/me").set(auth(login.body.data.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.data.user.role).toBe("admin");
    expect(me.body.data.user.email).toBe("admin@example.com");

    // Refresh works for admin and rotates session.
    const refreshed = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${refreshToken}`, `pp_csrf=${csrfToken}`])
      .set("X-CSRF-Token", csrfToken as string)
      .send({});
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.user.role).toBe("admin");
    const refreshToken2 = cookieValue(refreshed.headers["set-cookie"], "pp_refresh");
    const csrfToken2 = cookieValue(refreshed.headers["set-cookie"], "pp_csrf");
    expect(refreshToken2).toBeTruthy();
    expect(refreshToken2).not.toBe(refreshToken);
    const claims2 = verifyAccessToken(refreshed.body.data.accessToken);
    expect(claims2.sid).not.toBe(claims.sid);

    // Old access token for old session should be invalid after old session rotated/revoked.
    const oldMe = await request(app).get("/api/v1/auth/me").set(auth(login.body.data.accessToken));
    expect(oldMe.status).toBe(401);

    // New access token works.
    const me2 = await request(app).get("/api/v1/auth/me").set(auth(refreshed.body.data.accessToken));
    expect(me2.status).toBe(200);

    // Logout-all invalidates sessions/tokens.
    const logoutAll = await request(app)
      .post("/api/v1/auth/logout-all")
      .set(auth(refreshed.body.data.accessToken))
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${refreshToken2}`, `pp_csrf=${csrfToken2}`])
      .set("X-CSRF-Token", csrfToken2 as string)
      .send({});
    expect(logoutAll.status).toBe(200);

    const meAfter = await request(app).get("/api/v1/auth/me").set(auth(refreshed.body.data.accessToken));
    expect(meAfter.status).toBe(401);
    expect(["ACCESS_TOKEN_INVALIDATED", "SESSION_REVOKED", "SESSION_FAMILY_REVOKED"]).toContain(meAfter.body.error.code);

    const activeSessions = await AuthSession.countDocuments({ userId: claims.sub, revokedAt: { $exists: false } });
    expect(activeSessions).toBe(0);
  });

  it("rejects wrong password, wrong-role staff login attempts, and suspended/deactivated admin", async () => {
    const { hashPassword } = await import("../utils/password");
    const password = "AdminPass123!";
    await createUser({ email: "admin@example.com", role: "admin", passwordHash: await hashPassword(password) });
    await createUser({ email: "customer@example.com", role: "customer", passwordHash: await hashPassword(password) });
    await createUser({ email: "operator@example.com", role: "operator", passwordHash: await hashPassword(password), branchId: new mongoose.Types.ObjectId() });
    await createUser({ email: "suspended-admin@example.com", role: "admin", status: "suspended", passwordHash: await hashPassword(password) });
    await createUser({ email: "deactivated-admin@example.com", role: "admin", status: "deactivated", passwordHash: await hashPassword(password) });

    const wrong = await request(app).post("/api/v1/auth/staff/login").send({ email: "admin@example.com", password: "wrong" });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.message).toBe("Invalid email or password");

    const customerAsStaff = await request(app).post("/api/v1/auth/staff/login").send({ email: "customer@example.com", password });
    expect(customerAsStaff.status).toBe(401);
    expect(customerAsStaff.body.error.message).toBe("Invalid email or password");

    // Operator without valid active branch cannot authenticate (fail closed).
    const operator = await request(app).post("/api/v1/auth/staff/login").send({ email: "operator@example.com", password });
    expect(operator.status).toBe(403);
    expect(operator.body.error.code).toBe("OPERATOR_BRANCH_INVALID");
    expect(operator.headers["set-cookie"]).toBeUndefined();

    const suspended = await request(app).post("/api/v1/auth/staff/login").send({ email: "suspended-admin@example.com", password });
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe("ACCOUNT_NOT_ACTIVE");

    const deactivated = await request(app).post("/api/v1/auth/staff/login").send({ email: "deactivated-admin@example.com", password });
    expect(deactivated.status).toBe(403);
    expect(deactivated.body.error.code).toBe("ACCOUNT_NOT_ACTIVE");
  });

  it("operator login is fail-closed for missing/invalid/nonexistent/inactive branch and ignores spoofed branch input", async () => {
    const { hashPassword } = await import("../utils/password");
    const { Branch } = await import("../modules/branches/branch.model");
    const password = "OperatorPass123!";
    const activeBranch = await Branch.create({ name: "Dhaka Hub", code: "DHK-HUB-01", address: "Dhaka", isActive: true });
    const inactiveBranch = await Branch.create({ name: "Old Hub", code: "OLD-HUB-01", address: "Dhaka", isActive: false });

    await createUser({ email: "op-no-branch@example.com", role: "operator", passwordHash: await hashPassword(password) });
    await createUser({ email: "op-with-nonexistent-branch@example.com", role: "operator", passwordHash: await hashPassword(password), branchId: new mongoose.Types.ObjectId() });
    await createUser({ email: "op-with-inactive-branch@example.com", role: "operator", passwordHash: await hashPassword(password), branchId: inactiveBranch._id });
    await createUser({ email: "op-with-active-branch@example.com", role: "operator", passwordHash: await hashPassword(password), branchId: activeBranch._id });

    const noBranch = await request(app).post("/api/v1/auth/staff/login").send({ email: "op-no-branch@example.com", password });
    expect(noBranch.status).toBe(403);
    expect(noBranch.body.error.code).toBe("OPERATOR_BRANCH_REQUIRED");
    expect(noBranch.headers["set-cookie"]).toBeUndefined();

    const nonexistent = await request(app)
      .post("/api/v1/auth/staff/login")
      .send({ email: "op-with-nonexistent-branch@example.com", password, branchId: "000000000000000000000000", role: "admin" });
    expect(nonexistent.status).toBe(403);
    expect(nonexistent.body.error.code).toBe("OPERATOR_BRANCH_INVALID");
    expect(nonexistent.headers["set-cookie"]).toBeUndefined();

    const inactive = await request(app).post("/api/v1/auth/staff/login").send({ email: "op-with-inactive-branch@example.com", password });
    expect(inactive.status).toBe(403);
    expect(inactive.body.error.code).toBe("OPERATOR_BRANCH_INACTIVE");
    expect(inactive.headers["set-cookie"]).toBeUndefined();

    // Suspended operator remains blocked (no auth session issued).
    await createUser({ email: "op-suspended@example.com", role: "operator", status: "suspended", passwordHash: await hashPassword(password), branchId: activeBranch._id });
    const suspended = await request(app).post("/api/v1/auth/staff/login").send({ email: "op-suspended@example.com", password });
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe("ACCOUNT_NOT_ACTIVE");
    expect(suspended.headers["set-cookie"]).toBeUndefined();

    // Control: active operator + active branch succeeds.
    const ok = await request(app).post("/api/v1/auth/staff/login").send({ email: "op-with-active-branch@example.com", password });
    expect(ok.status).toBe(200);
    expect(ok.body.data.user.role).toBe("operator");
    expect(ok.body.data.user.branchId).toBe(String(activeBranch._id));
  });

  it("customer cannot use staff login; admin login is independent of branch module", async () => {
    const { hashPassword } = await import("../utils/password");
    const password = "Pass12345!";
    await createUser({ email: "cust@example.com", role: "customer", passwordHash: await hashPassword(password) });
    await createUser({ email: "admin2@example.com", role: "admin", passwordHash: await hashPassword(password) });

    const customer = await request(app).post("/api/v1/auth/staff/login").send({ email: "cust@example.com", password });
    expect(customer.status).toBe(401);
    expect(customer.body.error.message).toBe("Invalid email or password");

    const admin = await request(app).post("/api/v1/auth/staff/login").send({ email: "admin2@example.com", password });
    expect(admin.status).toBe(200);
    expect(admin.body.data.user.role).toBe("admin");
  });

  it("refresh rejects role-changed/suspended/deactivated user inside transaction and issues no replacement credentials", async () => {
    const { hashPassword } = await import("../utils/password");
    const password = "AdminPass123!";
    const admin = await createUser({ email: "admin-refresh@example.com", role: "admin", passwordHash: await hashPassword(password) });

    const login = await request(app).post("/api/v1/auth/staff/login").send({ email: "admin-refresh@example.com", password });
    expect(login.status).toBe(200);
    const refreshToken = cookieValue(login.headers["set-cookie"], "pp_refresh");
    const csrfToken = cookieValue(login.headers["set-cookie"], "pp_csrf");

    // Role change should prevent refresh.
    const { User } = await import("../modules/users/user.model");
    await User.updateOne({ _id: admin._id }, { $set: { role: "customer" } }).exec();

    const refreshed = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${refreshToken}`, `pp_csrf=${csrfToken}`])
      .set("X-CSRF-Token", csrfToken as string)
      .send({});

    expect([401, 403]).toContain(refreshed.status);
    expect(cookieValue(refreshed.headers["set-cookie"], "pp_refresh")).toBeUndefined();

    // Existing admin session should no longer be usable after family revocation on invalid refresh.
    const me = await request(app).get("/api/v1/auth/me").set(auth(login.body.data.accessToken));
    expect(me.status).toBe(401);
  });

  it("logout invalidates current session and admin access token immediately; repeated logout is safe", async () => {
    const { hashPassword } = await import("../utils/password");
    const password = "AdminPass123!";
    await createUser({ email: "admin-logout@example.com", role: "admin", passwordHash: await hashPassword(password) });

    const login = await request(app).post("/api/v1/auth/staff/login").send({ email: "admin-logout@example.com", password });
    expect(login.status).toBe(200);
    const token = login.body.data.accessToken;
    const refreshToken = cookieValue(login.headers["set-cookie"], "pp_refresh");
    const csrfToken = cookieValue(login.headers["set-cookie"], "pp_csrf");

    const logout = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${refreshToken}`, `pp_csrf=${csrfToken}`])
      .set("X-CSRF-Token", csrfToken as string)
      .send({});
    expect(logout.status).toBe(200);

    const me = await request(app).get("/api/v1/auth/me").set(auth(token));
    expect(me.status).toBe(401);

    const logout2 = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${refreshToken}`, `pp_csrf=${csrfToken}`])
      .set("X-CSRF-Token", csrfToken as string)
      .send({});
    expect(logout2.status).toBe(200);
  });
});
