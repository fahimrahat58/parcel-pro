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
  process.env.AUTH_RATE_LIMIT_WINDOW_MS = "900000";
  process.env.AUTH_RATE_LIMIT_MAX = "100";
  // Keep dedicated public limiter tight for deterministic tests; general limiter remains high.
  process.env.PUBLIC_RATE_LIMIT_WINDOW_MS = "60000";
  process.env.PUBLIC_RATE_LIMIT_MAX = "2";
};

beforeAll(() => setBaseEnv());
beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  setBaseEnv();
});

describe("Public endpoint rate limiting", () => {
  it("rate-limits anonymous public branch listing with consistent error response", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    vi.spyOn(branchService, "list").mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 1, sortBy: "name", sortOrder: "asc" },
    } as never);
    const { createApp } = await import("../app");
    const app = createApp();

    const ok1 = await request(app).get("/api/v1/public/branches");
    const ok2 = await request(app).get("/api/v1/public/branches");
    const limited = await request(app).get("/api/v1/public/branches");

    expect(ok1.status).toBe(200);
    expect(ok2.status).toBe(200);
    expect(limited.status).toBe(429);
    expect(limited.body).toMatchObject({
      success: false,
      error: { code: "RATE_LIMITED", message: "Too many requests. Please try again later." },
    });
  });

  it("rate-limits anonymous public parcel quote with consistent error response", async () => {
    const { parcelService } = await import("../modules/parcels/parcel.service");
    vi.spyOn(parcelService, "quote").mockResolvedValue({
      baseCharge: 120,
      additionalWeightUnits: 0,
      additionalCharge: 0,
      deliveryCharge: 120,
      currency: "BDT",
      originBranch: { id: "65f1f2f3f4f5f6f7f8f9f0b2", name: "A", code: "A-1" },
      destinationBranch: { id: "65f1f2f3f4f5f6f7f8f9f0b3", name: "B", code: "B-1" },
    } as never);
    const { createApp } = await import("../app");
    const app = createApp();

    const body = { originBranchId: "65f1f2f3f4f5f6f7f8f9f0b2", destinationBranchId: "65f1f2f3f4f5f6f7f8f9f0b3", weightKg: 1 };
    const ok1 = await request(app).post("/api/v1/public/parcels/quote").send(body);
    const ok2 = await request(app).post("/api/v1/public/parcels/quote").send(body);
    const limited = await request(app).post("/api/v1/public/parcels/quote").send(body);

    expect(ok1.status).toBe(200);
    expect(ok2.status).toBe(200);
    expect(limited.status).toBe(429);
    expect(limited.body).toMatchObject({
      success: false,
      error: { code: "RATE_LIMITED", message: "Too many requests. Please try again later." },
    });
  });
});
