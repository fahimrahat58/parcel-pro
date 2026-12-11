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
  name: "Test User",
  email: "test@example.com",
  role: "admin",
  status: "active",
  branchId: undefined,
  authProviders: ["local"],
  isEmailVerified: true,
  mustChangePassword: false,
  tokenVersion: 0,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

const sampleLog = () => ({
  _id: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0c3"),
  action: "parcel.status_changed",
  actorUserId: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0a1"),
  actorRole: "admin",
  entityType: "parcel",
  entityId: "65f1f2f3f4f5f6f7f8f9f0d4",
  summary: "Status changed",
  metadata: { from: "booked", to: "received_at_origin", password: "secret" },
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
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
  return { app: createApp(), token };
};

describe("Audit log routes (Phase 06)", () => {
  it("rejects unauthenticated and non-admin access", async () => {
    const { createApp } = await import("../app");
    const app = createApp();
    const unauth = await request(app).get("/api/v1/audit-logs");
    expect(unauth.status).toBe(401);

    for (const role of ["customer", "operator"] as const) {
      vi.resetModules(); setBaseEnv();
      const { app: roleApp, token } = await loadAppWithAuth(makeUser({ role, email: role+"@example.com", ...(role==="operator"?{branchId:new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0b2")}: {}) }));
      const res = await request(roleApp).get("/api/v1/audit-logs").set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(role === "customer" ? 403 : 403);
    }
  });

  it("lists audit logs for admin with filters/pagination", async () => {
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const spy = vi.spyOn(auditLogService, "query").mockResolvedValue({
      items: [sampleLog()],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1, sortOrder: "desc" },
    } as never);
    const { app, token } = await loadAppWithAuth(makeUser());
    const res = await request(app)
      .get("/api/v1/audit-logs?page=1&limit=20&entityType=parcel&action=parcel.status_changed")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.items[0].action).toBe("parcel.status_changed");
    expect(spy).toHaveBeenCalled();
    const arg = spy.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(arg.entityType).toBe("parcel");
    expect(arg.action).toBe("parcel.status_changed");
  });

  it("gets audit log detail for admin and returns 404 when missing", async () => {
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const spy = vi.spyOn(auditLogService, "findById");
    spy.mockResolvedValueOnce(sampleLog() as never);
    const { app, token } = await loadAppWithAuth(makeUser());
    const ok = await request(app).get("/api/v1/audit-logs/65f1f2f3f4f5f6f7f8f9f0c3").set("Authorization", `Bearer ${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.auditLog.id).toBe("65f1f2f3f4f5f6f7f8f9f0c3");

    spy.mockResolvedValueOnce(null as never);
    const { app: app2, token: token2 } = await loadAppWithAuth(makeUser());
    const missing = await request(app2).get("/api/v1/audit-logs/65f1f2f3f4f5f6f7f8f9f0c9").set("Authorization", `Bearer ${token2}`);
    expect(missing.status).toBe(404);
  });

  it("rejects invalid query params", async () => {
    const { app, token } = await loadAppWithAuth(makeUser());
    const res = await request(app).get("/api/v1/audit-logs?limit=999").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(400);
  });
});
