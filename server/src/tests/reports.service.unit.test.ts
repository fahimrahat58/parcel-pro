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

  it("uses currentBranchId scope consistently for operator parcel summary and parcel report", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { CodRecord } = await import("../modules/parcels/cod-record.model");
    const pAgg = vi.spyOn(Parcel, "aggregate").mockReturnValue({ exec: async () => [] } as never);
    const cAgg = vi.spyOn(CodRecord, "aggregate").mockReturnValue({ exec: async () => [] } as never);
    const { reportService } = await import("../modules/reports/report.service");
    const branchId = "65f1f2f3f4f5f6f7f8f9f0b2";

    await reportService.summary({} as never, { userId: "u1", role: "operator", branchId } as never);
    await reportService.parcels({} as never, { userId: "u1", role: "operator", branchId } as never);

    const summaryParcelMatch = (pAgg.mock.calls[0]?.[0] as Array<{ $match?: Record<string, unknown> }>)?.[0]?.$match as Record<string, unknown>;
    const parcelReportMatch = (pAgg.mock.calls[1]?.[0] as Array<{ $match?: Record<string, unknown> }>)?.[0]?.$match as Record<string, unknown>;
    const codMatch = (cAgg.mock.calls[0]?.[0] as Array<{ $match?: Record<string, unknown> }>)?.[0]?.$match as Record<string, unknown>;

    expect(summaryParcelMatch.currentBranchId).toBeDefined();
    expect((summaryParcelMatch as { originBranchId?: unknown }).originBranchId).toBeUndefined();
    expect(parcelReportMatch.currentBranchId).toBeDefined();
    expect((parcelReportMatch as { originBranchId?: unknown }).originBranchId).toBeUndefined();
    expect(codMatch.branchId).toBeDefined();
  });

  it("computes pending prepaid and pending COD amounts without double-counting and excludes ineligible statuses by aggregation buckets", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { CodRecord } = await import("../modules/parcels/cod-record.model");
    const { Payment } = await import("../modules/payments/payment.model");
    vi.spyOn(Parcel, "aggregate").mockReturnValue({ exec: async () => [{ _id: "delivered", count: 3 }, { _id: "cancelled", count: 1 }] } as never);
    vi.spyOn(CodRecord, "aggregate").mockReturnValue({ exec: async () => [
      { _id: "pending", count: 2, amountDue: 500, amountCollected: 100 }, // pendingAmount 400
      { _id: "collected", count: 1, amountDue: 300, amountCollected: 300 },
      { _id: "cancelled", count: 1, amountDue: 200, amountCollected: 0 }, // excluded from pending
    ] } as never);
    vi.spyOn(Payment, "aggregate").mockReturnValue({ exec: async () => [
      { _id: "paid", count: 1, amount: 120 },
      { _id: "pending", count: 1, amount: 80 },
      { _id: "initiated", count: 1, amount: 60 },
      { _id: "validating", count: 1, amount: 40 },
      { _id: "failed", count: 2, amount: 999 }, // excluded from pending amount bucket
      { _id: "cancelled", count: 1, amount: 500 },
    ] } as never);

    const { reportService } = await import("../modules/reports/report.service");
    const result = await reportService.summary({} as never, { userId: "admin1", role: "admin" } as never);

    expect(result.cod.totalAmountDue).toBe(1000);
    expect(result.cod.totalAmountCollected).toBe(400);
    expect(result.cod.pendingCount).toBe(2);
    expect(result.cod.collectedCount).toBe(1);
    expect(result.cod.pendingAmount).toBe(400); // only pending bucket, not cancelled
    expect(result.payments?.totalPaidAmount).toBe(120);
    expect(result.payments?.pendingAmount).toBe(180); // pending+initiated+validating only
    expect(result.payments?.paidCount).toBe(1);
    expect(result.payments?.failedCount).toBe(2);
    expect(result.payments?.cancelledCount).toBe(1);
    // total is sum of counts (no double-count) = 7 rows
    expect(result.payments?.total).toBe(7);
  });

  it("does not include payment aggregation for non-admin summary", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { CodRecord } = await import("../modules/parcels/cod-record.model");
    const { Payment } = await import("../modules/payments/payment.model");
    vi.spyOn(Parcel, "aggregate").mockReturnValue({ exec: async () => [] } as never);
    vi.spyOn(CodRecord, "aggregate").mockReturnValue({ exec: async () => [] } as never);
    const payAgg = vi.spyOn(Payment, "aggregate").mockReturnValue({ exec: async () => [] } as never);
    const { reportService } = await import("../modules/reports/report.service");
    const result = await reportService.summary({} as never, { userId: "op1", role: "operator", branchId: "65f1f2f3f4f5f6f7f8f9f0b2" } as never);
    expect((result as { payments?: unknown }).payments).toBeUndefined();
    expect(payAgg).not.toHaveBeenCalled();
  });

});
