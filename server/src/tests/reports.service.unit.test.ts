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
};

beforeAll(() => setBaseEnv());
beforeEach(() => { vi.restoreAllMocks(); vi.resetModules(); setBaseEnv(); });

describe("ReportService (Phase 06)", () => {
  it("scopes operator reports to assigned branch and rejects requested other branch", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { CodRecord } = await import("../modules/parcels/cod-record.model");
    const pAgg = vi.spyOn(Parcel, "aggregate").mockReturnValue({ exec: async () => [{ _id: "delivered", count: 2 }] } as never);
    const cAgg = vi.spyOn(CodRecord, "aggregate").mockReturnValue({ exec: async () => [{ _id: "collected", count: 1, amountDue: 100, amountCollected: 100 }] } as never);
    const { reportService } = await import("../modules/reports/report.service");
    const branchId = "65f1f2f3f4f5f6f7f8f9f0b2";
    await expect(reportService.summary({ branchId: "65f1f2f3f4f5f6f7f8f9f0ff" } as never, { userId: "u1", role: "operator", branchId } as never))
      .rejects.toMatchObject({ statusCode: 403, code: "BRANCH_SCOPE_FORBIDDEN" });
    expect(pAgg).not.toHaveBeenCalled();
    expect(cAgg).not.toHaveBeenCalled();
  });

  it("rejects operator without assigned branch", async () => {
    const { reportService } = await import("../modules/reports/report.service");
    await expect(reportService.parcels({} as never, { userId: "u1", role: "operator" } as never))
      .rejects.toMatchObject({ statusCode: 403, code: "OPERATOR_BRANCH_REQUIRED" });
  });

  it("rejects invalid operator branch id (fail closed)", async () => {
    const { reportService } = await import("../modules/reports/report.service");
    await expect(reportService.cod({} as never, { userId: "u1", role: "operator", branchId: "bad-id" } as never))
      .rejects.toMatchObject({ statusCode: 403, code: "OPERATOR_BRANCH_REQUIRED" });
  });
});
