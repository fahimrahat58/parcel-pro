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
  for (const c of Object.values(mongoose.connection.collections)) {
    if (c) await c.deleteMany({});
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
    role: "operator",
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

describeReplica("P3-H.2 operator active-branch validation (real MongoDB replica set)", () => {
  let app: Application;
  let password: string;

  beforeAll(async () => {
    setBaseEnv();
    vi.resetModules();
    const { connectDatabase } = await import("../database/connect");
    const { requireAuth, requireOperator } = await import("../middlewares/auth");
    const { asyncHandler } = await import("../utils/asyncHandler");
    const { errorHandler } = await import("../middlewares/error-handler");
    const { notFoundHandler } = await import("../middlewares/not-found");
    const express = (await import("express")).default;
    const cookieParser = (await import("cookie-parser")).default;
    const { apiRouter } = await import("../routes");
    app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use("/api/v1", apiRouter);
    app.get(
      "/api/v1/__test/operator-protected",
      requireAuth,
      requireOperator,
      asyncHandler(async (_req, res) => {
        res.json({ success: true, data: { ok: true } });
      }),
    );
    app.use(notFoundHandler);
    app.use(errorHandler);
    await connectDatabase();
    const { hashPassword } = await import("../utils/password");
    password = await hashPassword("OperatorPass123!");
  });

  beforeEach(async () => {
    await clearDb();
  });

  afterAll(async () => {
    await clearDb();
    const { disconnectDatabase } = await import("../database/connect");
    await disconnectDatabase();
  });

  it("allows operator login + protected access only when assigned branch exists and is active", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const branch = await Branch.create({ name: "Dhaka Hub", code: "DHK-HUB-01", address: "Dhaka Address", isActive: true });
    await createUser({ email: "op@example.com", role: "operator", passwordHash: password, branchId: branch._id });

    const login = await request(app).post("/api/v1/auth/staff/login").send({ email: "op@example.com", password: "OperatorPass123!" });
    expect(login.status).toBe(200);
    expect(login.body.data.user.role).toBe("operator");
    expect(login.body.data.user.branchId).toBe(String(branch._id));

    const protectedRes = await request(app)
      .get("/api/v1/__test/operator-protected")
      .set(auth(login.body.data.accessToken));
    expect(protectedRes.status).toBe(200);
    expect(protectedRes.body.data.ok).toBe(true);
  });

  it("denies protected operator access when branch is missing/inactive and on DB lookup failure; admin unaffected", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { signAccessToken } = await import("../utils/jwt");
    const { sessionService } = await import("../modules/sessions/session.service");

    const active = await Branch.create({ name: "Active", code: "ACT-01", address: "Active Address", isActive: true });
    const inactive = await Branch.create({ name: "Inactive", code: "INA-01", address: "Inactive Address", isActive: false });
    const opMissing = await createUser({ email: "missing@example.com", role: "operator", passwordHash: password, branchId: new mongoose.Types.ObjectId() });
    const opInactive = await createUser({ email: "inactive@example.com", role: "operator", passwordHash: password, branchId: inactive._id });
    const admin = await createUser({ email: "admin@example.com", role: "admin", passwordHash: password });
    const customer = await createUser({ email: "cust@example.com", role: "customer", passwordHash: password });

    const makeToken = async (user: { _id: mongoose.Types.ObjectId; role: "customer" | "operator" | "admin"; tokenVersion: number }) => {
      const created = await sessionService.createSession({ userId: user._id, role: user.role });
      return signAccessToken({ userId: String(user._id), role: user.role, tokenVersion: user.tokenVersion, sessionId: String(created.session._id) });
    };

    const missingToken = await makeToken(opMissing);
    const inactiveToken = await makeToken(opInactive);
    const adminToken = await makeToken(admin);
    const customerToken = await makeToken(customer);

    const missingRes = await request(app).get("/api/v1/__test/operator-protected").set(auth(missingToken));
    expect(missingRes.status).toBe(403);
    expect(missingRes.body.error.code).toBe("OPERATOR_BRANCH_INVALID");

    const inactiveRes = await request(app).get("/api/v1/__test/operator-protected").set(auth(inactiveToken));
    expect(inactiveRes.status).toBe(403);
    expect(inactiveRes.body.error.code).toBe("OPERATOR_BRANCH_INACTIVE");

    // DB lookup failure fail-closed
    const opActive = await createUser({ email: "dbfail@example.com", role: "operator", passwordHash: password, branchId: active._id });
    const dbFailToken = await makeToken(opActive);
    const spy = vi.spyOn(Branch, "findById").mockImplementationOnce((() => { throw new Error("db down"); }) as unknown as typeof Branch.findById);
    const dbFailRes = await request(app).get("/api/v1/__test/operator-protected").set(auth(dbFailToken));
    expect(dbFailRes.status).toBe(403);
    expect(dbFailRes.body.error.code).toBe("OPERATOR_BRANCH_VALIDATION_UNAVAILABLE");
    spy.mockRestore();

    // customer/admin behavior unchanged
    const customerRes = await request(app).get("/api/v1/__test/operator-protected").set(auth(customerToken));
    expect(customerRes.status).toBe(403);
    expect(customerRes.body.error.code).toBe("OPERATOR_ACCOUNT_REQUIRED");
    const adminRes = await request(app).get("/api/v1/__test/operator-protected").set(auth(adminToken));
    expect(adminRes.status).toBe(403);
    expect(adminRes.body.error.code).toBe("OPERATOR_ACCOUNT_REQUIRED");
  });

  it("refresh allows active operator on active branch; blocks on deactivated/deleted/missing branch and issues no replacement token", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { User } = await import("../modules/users/user.model");

    const branch = await Branch.create({ name: "Refresh Hub", code: "REF-01", address: "Refresh Address", isActive: true });
    await createUser({ email: "op-refresh@example.com", role: "operator", passwordHash: password, branchId: branch._id });

    const login = await request(app).post("/api/v1/auth/staff/login").send({ email: "op-refresh@example.com", password: "OperatorPass123!" });
    expect(login.status).toBe(200);
    const refreshToken = cookieValue(login.headers["set-cookie"], "pp_refresh");
    const csrfToken = cookieValue(login.headers["set-cookie"], "pp_csrf");
    expect(refreshToken).toBeTruthy();
    expect(csrfToken).toBeTruthy();

    // active branch permits refresh
    const refreshed = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${refreshToken}`, `pp_csrf=${csrfToken}`])
      .set("X-CSRF-Token", csrfToken as string)
      .send({});
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.user.role).toBe("operator");
    const refreshToken2 = cookieValue(refreshed.headers["set-cookie"], "pp_refresh");
    const csrfToken2 = cookieValue(refreshed.headers["set-cookie"], "pp_csrf");
    expect(refreshToken2).toBeTruthy();
    expect(refreshToken2).not.toBe(refreshToken);

    // deactivate branch -> refresh must fail closed and issue no replacement
    await Branch.updateOne({ _id: branch._id }, { $set: { isActive: false } }).exec();
    const blocked = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${refreshToken2}`, `pp_csrf=${csrfToken2}`])
      .set("X-CSRF-Token", csrfToken2 as string)
      .send({});
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("OPERATOR_BRANCH_INACTIVE");
    expect(cookieValue(blocked.headers["set-cookie"], "pp_refresh")).toBeUndefined();

    const op = await User.findOne({ email: "op-refresh@example.com" }).lean().exec();
    const active = await AuthSession.countDocuments({ userId: op?._id, revokedAt: { $exists: false } });
    expect(active).toBe(0);

    // deleted branch case
    const branch2 = await Branch.create({ name: "Delete Hub", code: "DEL-01", address: "Delete Address", isActive: true });
    await createUser({ email: "op-del@example.com", role: "operator", passwordHash: password, branchId: branch2._id });
    const login2 = await request(app).post("/api/v1/auth/staff/login").send({ email: "op-del@example.com", password: "OperatorPass123!" });
    const rt = cookieValue(login2.headers["set-cookie"], "pp_refresh");
    const ct = cookieValue(login2.headers["set-cookie"], "pp_csrf");
    await Branch.deleteOne({ _id: branch2._id }).exec();
    const deleted = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", ORIGIN)
      .set("Cookie", [`pp_refresh=${rt}`, `pp_csrf=${ct}`])
      .set("X-CSRF-Token", ct as string)
      .send({});
    expect(deleted.status).toBe(403);
    expect(deleted.body.error.code).toBe("OPERATOR_BRANCH_INVALID");
    expect(cookieValue(deleted.headers["set-cookie"], "pp_refresh")).toBeUndefined();
  });
});
