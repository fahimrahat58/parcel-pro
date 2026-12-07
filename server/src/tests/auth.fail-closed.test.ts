import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const setBaseEnv = () => {
  process.env.NODE_ENV = "test";
  process.env.PORT = "5000";
  process.env.MONGO_URI = "mongodb://127.0.0.1:27017/parcelpro_test";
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

beforeAll(() => { setBaseEnv(); });
beforeEach(() => { vi.resetModules(); setBaseEnv(); });

describe("P3-D auth transaction failure behavior (mocked)", () => {
  it("login fails closed when session creation cannot use transactions", async () => {
    const { AppError } = await import("../errors/AppError");
    const { userService } = await import("../modules/users/user.service");
    const { sessionService } = await import("../modules/sessions/session.service");
    const { auditLogService } = await import("../modules/audit/audit-log.service");

    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    vi.spyOn(userService, "findByEmailForAuth").mockResolvedValue({
      _id: "65f1f2f3f4f5f6f7f8f9f0a1",
      name: "User",
      email: "user@example.com",
      role: "customer",
      status: "active",
      authProviders: ["local"],
      isEmailVerified: true,
      mustChangePassword: false,
      failedLoginCount: 0,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      passwordHash: await (await import("../utils/password")).hashPassword("CorrectHorse1!"),
    } as never);
    vi.spyOn(sessionService, "createSession").mockRejectedValue(
      new AppError("MongoDB transactions are required but not supported by the current deployment. Use a replica set or mongos.", 503, { code: "MONGODB_TRANSACTIONS_REQUIRED" }),
    );

    const { createApp } = await import("../app");
    const app = createApp();
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "user@example.com", password: "CorrectHorse1!" });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("MONGODB_TRANSACTIONS_REQUIRED");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("refresh fails closed when rotation transaction is unavailable", async () => {
    const { AppError } = await import("../errors/AppError");
    const { sessionService } = await import("../modules/sessions/session.service");
    const { auditLogService } = await import("../modules/audit/audit-log.service");

    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    // Existing session found so CSRF binding passes, then rotation fails closed.
    vi.spyOn(sessionService, "getSessionByRefreshToken").mockResolvedValue({
      _id: "65f1f2f3f4f5f6f7f8f9f0a1",
      userId: "65f1f2f3f4f5f6f7f8f9f0a2",
      csrfTokenHash: (await import("../utils/security")).sha256("csrf-token"),
      tokenFamilyId: "fam-1",
    } as never);
    vi.spyOn(sessionService, "rotateSession").mockRejectedValue(
      new AppError("MongoDB transactions are required but not supported by the current deployment. Use a replica set or mongos.", 503, { code: "MONGODB_TRANSACTIONS_REQUIRED" }),
    );

    const { createApp } = await import("../app");
    const app = createApp();
    const res = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", ["pp_refresh=refresh-token", "pp_csrf=csrf-token"])
      .set("X-CSRF-Token", "csrf-token");

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("MONGODB_TRANSACTIONS_REQUIRED");
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("logout-all fails closed when transactional revocation is unavailable", async () => {
    const { AppError } = await import("../errors/AppError");
    const { userService } = await import("../modules/users/user.service");
    const { sessionService } = await import("../modules/sessions/session.service");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const { signAccessToken } = await import("../utils/jwt");

    const user = {
      _id: "65f1f2f3f4f5f6f7f8f9f0a1",
      name: "User",
      email: "user@example.com",
      role: "customer" as const,
      status: "active" as const,
      authProviders: ["local" as const],
      isEmailVerified: true,
      mustChangePassword: false,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      failedLoginCount: 0,
    };

    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    vi.spyOn(userService, "findById").mockResolvedValue(user as never);
    // Simulate the real transactional guard (or an in-txn failure): fail closed.
    vi.spyOn(sessionService, "revokeAllActiveSessionsForUser").mockRejectedValue(
      new AppError("MongoDB transactions are required but not supported by the current deployment. Use a replica set or mongos.", 503, { code: "MONGODB_TRANSACTIONS_REQUIRED" }),
    );

    vi.spyOn(sessionService, "validateActiveSessionById").mockResolvedValue({ _id: "65f1f2f3f4f5f6f7f8f9f0b2", userId: user._id, tokenFamilyId: "fam-1" } as never);
    const token = signAccessToken({ userId: user._id, role: "customer", tokenVersion: 0, sessionId: "65f1f2f3f4f5f6f7f8f9f0b2" });
    const { createApp } = await import("../app");
    const app = createApp();
    const res = await request(app).post("/api/v1/auth/logout-all").set("Authorization", `Bearer ${token}`);

    // Fail closed: no 200, no cookie clearing. In a disconnected environment the
    // transaction guard may surface DB_NOT_CONNECTED before the service mock; in a
    // connected-but-non-transactional deployment it surfaces MONGODB_TRANSACTIONS_REQUIRED.
    expect(res.status).toBe(503);
    expect(["DB_NOT_CONNECTED", "MONGODB_TRANSACTIONS_REQUIRED"]).toContain(res.body.error.code);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});
