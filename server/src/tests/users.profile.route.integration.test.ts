import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";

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

const makeUser = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0a1"),
  name: "Customer",
  email: "c@example.com",
  role: "customer",
  status: "active",
  authProviders: ["local"],
  isEmailVerified: true,
  mustChangePassword: false,
  tokenVersion: 0,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

beforeAll(() => setBaseEnv());
beforeEach(() => { vi.restoreAllMocks(); vi.resetModules(); setBaseEnv(); });

const loadAppWithAuth = async (user: ReturnType<typeof makeUser>) => {
  const { sessionService } = await import("../modules/sessions/session.service");
  const { userService } = await import("../modules/users/user.service");
  const { signAccessToken } = await import("../utils/jwt");
  const sessionId = new Types.ObjectId().toString();
  vi.spyOn(sessionService, "validateActiveSessionById").mockResolvedValue({ _id: new Types.ObjectId(sessionId), userId: user._id, tokenFamilyId: "fam-1" } as never);
  vi.spyOn(userService, "findById").mockResolvedValue(user as never);
  const token = signAccessToken({ userId: String(user._id), role: user.role as "admin" | "customer" | "operator", tokenVersion: user.tokenVersion as number, sessionId });
  const { createApp } = await import("../app");
  return { app: createApp(), token, userService };
};

describe("Customer self profile route", () => {
  it("rejects unauthenticated requests", async () => {
    const { createApp } = await import("../app");
    const app = createApp();
    const res = await request(app).patch("/api/v1/users/me/profile").send({ name: "X" });
    expect(res.status).toBe(401);
  });

  it("rejects operator/admin on customer-only endpoint", async () => {
    for (const role of ["operator", "admin"] as const) {
      vi.resetModules(); setBaseEnv();
      const { app, token } = await loadAppWithAuth(makeUser({ role, email: role + "@example.com" }));
      const res = await request(app).patch("/api/v1/users/me/profile").set("Authorization", `Bearer ${token}`).send({ name: "Blocked Name" });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }
  });

  it("allows active customer to update own profile and returns safe user", async () => {
    const { app, token, userService } = await loadAppWithAuth(makeUser());
    const updated = makeUser({ name: "New Name", phone: "+8801700000000" });
    const spy = vi.spyOn(userService, "updateOwnProfile").mockResolvedValue(updated as never);
    const res = await request(app).patch("/api/v1/users/me/profile").set("Authorization", `Bearer ${token}`).send({ name: "New Name", phone: "+8801700000000" });
    expect(res.status).toBe(200);
    expect(res.body.data.user.name).toBe("New Name");
    expect(res.body.data.user).not.toHaveProperty("passwordHash");
    expect(res.body.data.user).not.toHaveProperty("tokenVersion");
    expect(spy).toHaveBeenCalled();
  });

  it("rejects protected/unknown fields", async () => {
    const { app, token } = await loadAppWithAuth(makeUser());
    const res = await request(app).patch("/api/v1/users/me/profile").set("Authorization", `Bearer ${token}`).send({ role: "admin" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
