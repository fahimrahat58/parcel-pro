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

describe("Report routes (Phase 06)", () => {
  it("rejects unauthenticated requests", async () => {
    const { createApp } = await import("../app");
    const app = createApp();
    const res = await request(app).get("/api/v1/reports/summary");
    expect(res.status).toBe(401);
  });

  it("rejects customer access to reports", async () => {
    const { app, token } = await loadAppWithAuth(makeUser({ role: "customer", email: "c@example.com" }));
    const res = await request(app).get("/api/v1/reports/summary").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it("allows admin to access summary/parcel/cod/payment reports", async () => {
    const { reportService } = await import("../modules/reports/report.service");
    vi.spyOn(reportService, "summary").mockResolvedValue({ parcels: { total: 0, byStatus: {}, delivered: 0, inTransit: 0, cancelled: 0 }, cod: { totalRecords: 0, totalAmountDue: 0, totalAmountCollected: 0, pendingCount: 0, collectedCount: 0, pendingAmount: 0 }, range: {}, scope: { type: "global" } } as never);
    vi.spyOn(reportService, "parcels").mockResolvedValue({ range: {}, scope: { type: "global" }, total: 0, items: [] } as never);
    vi.spyOn(reportService, "cod").mockResolvedValue({ range: {}, scope: { type: "global" }, totals: { count: 0, amountDue: 0, amountCollected: 0, pendingAmount: 0 }, items: [] } as never);
    vi.spyOn(reportService, "payments").mockResolvedValue({ range: {}, scope: { type: "global" }, totals: { count: 0, amount: 0, paidAmount: 0 }, items: [] } as never);
    const { app, token } = await loadAppWithAuth(makeUser({ role: "admin" }));

    for (const path of ["/api/v1/reports/summary", "/api/v1/reports/parcels", "/api/v1/reports/cod", "/api/v1/reports/payments"]) {
      const res = await request(app).get(path).set("Authorization", `Bearer ${token}`);
      expect(res.status, path).toBe(200);
      expect(res.body.success).toBe(true);
    }
  });

  it("allows operator summary/parcel/cod but denies payment reports", async () => {
    const { reportService } = await import("../modules/reports/report.service");
    vi.spyOn(reportService, "summary").mockResolvedValue({ parcels: { total: 1, byStatus: {}, delivered: 0, inTransit: 0, cancelled: 0 }, cod: { totalRecords: 0, totalAmountDue: 0, totalAmountCollected: 0, pendingCount: 0, collectedCount: 0, pendingAmount: 0 }, range: {}, scope: { type: "branch", branchId: "65f1f2f3f4f5f6f7f8f9f0b2" } } as never);
    vi.spyOn(reportService, "parcels").mockResolvedValue({ range: {}, scope: { type: "branch", branchId: "x" }, total: 0, items: [] } as never);
    vi.spyOn(reportService, "cod").mockResolvedValue({ range: {}, scope: { type: "branch", branchId: "x" }, totals: { count: 0, amountDue: 0, amountCollected: 0, pendingAmount: 0 }, items: [] } as never);
    const { app, token } = await loadAppWithAuth(makeUser({ role: "operator", email: "op@example.com", branchId: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0b2") }));

    for (const path of ["/api/v1/reports/summary", "/api/v1/reports/parcels", "/api/v1/reports/cod"]) {
      const res = await request(app).get(path).set("Authorization", `Bearer ${token}`);
      expect(res.status, path).toBe(200);
    }
    const denied = await request(app).get("/api/v1/reports/payments").set("Authorization", `Bearer ${token}`);
    expect(denied.status).toBe(403);
  });

  it("rejects invalid date range query", async () => {
    const { reportService } = await import("../modules/reports/report.service");
    vi.spyOn(reportService, "summary").mockResolvedValue({} as never);
    const { app, token } = await loadAppWithAuth(makeUser({ role: "admin" }));
    const res = await request(app).get("/api/v1/reports/summary?from=not-a-date").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(400);
  });
});
