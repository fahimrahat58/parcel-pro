import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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
  process.env.AUTH_RATE_LIMIT_WINDOW_MS = "60000";
  process.env.AUTH_RATE_LIMIT_MAX = "2";
};

beforeAll(() => {
  setBaseEnv();
});

beforeEach(() => {
  vi.resetModules();
  setBaseEnv();
});

describe("P3-D auth rate limiting (mocked)", () => {
  it("rate-limits login attempts", async () => {
    const { userService } = await import("../modules/users/user.service");
    const { auditLogService } = await import("../modules/audit/audit-log.service");

    // Keep this test independent of MongoDB connectivity.
    vi.spyOn(userService, "findByEmailForAuth").mockResolvedValue(null);
    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);

    const { createApp } = await import("../app");
    const app = createApp();

    const payload = { email: "rate-limit@example.com", password: "WrongPassword1!" };
    const first = await request(app).post("/api/v1/auth/login").send(payload);
    const second = await request(app).post("/api/v1/auth/login").send(payload);
    const third = await request(app).post("/api/v1/auth/login").send(payload);

    expect(first.status).toBe(401);
    expect(second.status).toBe(401);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe("RATE_LIMITED");
  }, 20000);
});
