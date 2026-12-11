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
  process.env.TRACKING_RATE_LIMIT_WINDOW_MS = "60000";
  process.env.TRACKING_RATE_LIMIT_MAX = "20";
  process.env.SSLCOMMERZ_STORE_ID = "teststore";
  process.env.SSLCOMMERZ_STORE_PASSWORD = "testpass";
  process.env.SSLCOMMERZ_IS_SANDBOX = "true";
  process.env.SSLCOMMERZ_SUCCESS_URL = "http://localhost:5000/api/v1/payments/sslcommerz/success";
  process.env.SSLCOMMERZ_FAIL_URL = "http://localhost:5000/api/v1/payments/sslcommerz/fail";
  process.env.SSLCOMMERZ_CANCEL_URL = "http://localhost:5000/api/v1/payments/sslcommerz/cancel";
  process.env.SSLCOMMERZ_IPN_URL = "http://localhost:5000/api/v1/payments/sslcommerz/ipn";
  process.env.FRONTEND_PAYMENT_RESULT_URL_BASE = "http://localhost:3000/dashboard/payments/result";
};

const oid = (s: string) => new Types.ObjectId(s);
const customerId = oid("65f1f2f3f4f5f6f7f8f9f001");
const otherCustomerId = oid("65f1f2f3f4f5f6f7f8f9f002");
const parcelId = oid("65f1f2f3f4f5f6f7f8f9f100");
const paymentId = oid("65f1f2f3f4f5f6f7f8f9f200");

const parcelDoc = (overrides: Record<string, unknown> = {}) => ({
  _id: parcelId,
  trackingId: "PPABCD23456EF",
  customerId,
  paymentType: "prepaid",
  paymentStatus: "pending",
  status: "booked",
  deliveryCharge: 120,
  sender: { name: "Alice", phone: "01700000000", address: "Dhaka" },
  originBranchId: oid("65f1f2f3f4f5f6f7f8f9f010"),
  ...overrides,
});

type AnyDoc = Record<string, unknown> & { save: () => Promise<AnyDoc>; toObject: () => AnyDoc; set: (k: string, v: unknown) => void };
const paymentDoc = (overrides: Record<string, unknown> = {}) => {
  const doc: AnyDoc = {
    _id: paymentId,
    parcelId,
    customerId,
    provider: "sslcommerz",
    purpose: "parcel_prepaid",
    status: "pending",
    amount: 120,
    currency: "BDT",
    tranId: "PPTTEST123456",
    initiatedAt: new Date("2026-01-01T00:00:00.000Z"),
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    save: vi.fn(async () => doc),
    toObject() { return { ...doc }; },
    set(k: string, v: unknown) { doc[k] = v; },
    ...overrides,
  };
  return doc;
};

beforeAll(() => setBaseEnv());
beforeEach(() => { vi.restoreAllMocks(); vi.resetModules(); setBaseEnv(); });

describe("PaymentService", () => {
  it("initiates prepaid SSLCommerz payment for eligible owned parcel and ignores client amount tampering", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { Payment } = await import("../modules/payments/payment.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const gateway = await import("../modules/payments/sslcommerz.client");
    vi.spyOn(Parcel, "findById").mockReturnValue({ lean: () => ({ exec: async () => parcelDoc() }) } as never);
    vi.spyOn(Payment, "findOne").mockReturnValue({ sort: () => ({ lean: () => ({ exec: async () => null }) }), lean: () => ({ exec: async () => null }) } as never);
    const created = paymentDoc({ status: "initiated", gatewayUrl: undefined, sessionKey: undefined });
    vi.spyOn(Payment, "create").mockImplementation((async (docs: unknown[]) => { Object.assign(created, (docs[0] ?? {}) as Record<string, unknown>); return [created]; }) as unknown as typeof Payment.create);
    vi.spyOn(Payment, "updateOne").mockReturnValue({ exec: async () => ({}) } as never);
    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    const initSpy = vi.spyOn(gateway, "initiateSslCommerzSession").mockResolvedValue({ GatewayPageURL: "https://sandbox.sslcommerz.com/gw/1", sessionkey: "sess_1" } as never);
    const { paymentService } = await import("../modules/payments/payment.service");

    const result = await paymentService.initiateForParcel({ parcelId: String(parcelId), amount: 1, currency: "USD" } as never, { userId: String(customerId), role: "customer" } as never);

    expect(initSpy).toHaveBeenCalled();
    const payload = (initSpy.mock.calls[0]?.[0] ?? {}) as unknown as Record<string, unknown>;
    expect(payload.total_amount).toBe(120);
    expect(payload.currency).toBe("BDT");
    expect(String(payload.tran_id)).toMatch(/^PPT/);
    expect(result.payment.tranId).toBe(String(payload.tran_id));
    expect(result.payment.gatewayUrl).toBe("https://sandbox.sslcommerz.com/gw/1");
    expect(result.created).toBe(true);
  });

  it("rejects initiation for another customer's parcel", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    vi.spyOn(Parcel, "findById").mockReturnValue({ lean: () => ({ exec: async () => parcelDoc() }) } as never);
    const { paymentService } = await import("../modules/payments/payment.service");
    await expect(paymentService.initiateForParcel({ parcelId: String(parcelId) } as never, { userId: String(otherCustomerId), role: "customer" } as never))
      .rejects.toMatchObject({ statusCode: 404, code: "PARCEL_NOT_FOUND" });
  });

  it("rejects COD parcel for prepaid checkout", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    vi.spyOn(Parcel, "findById").mockReturnValue({ lean: () => ({ exec: async () => parcelDoc({ paymentType: "cod" }) }) } as never);
    const { paymentService } = await import("../modules/payments/payment.service");
    await expect(paymentService.initiateForParcel({ parcelId: String(parcelId) } as never, { userId: String(customerId), role: "customer" } as never))
      .rejects.toMatchObject({ statusCode: 409, code: "PAYMENT_NOT_ELIGIBLE" });
  });

  it("marks failed when gateway init fails and does not mark parcel paid", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { Payment } = await import("../modules/payments/payment.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const gateway = await import("../modules/payments/sslcommerz.client");
    vi.spyOn(Parcel, "findById").mockReturnValue({ lean: () => ({ exec: async () => parcelDoc() }) } as never);
    vi.spyOn(Payment, "findOne").mockReturnValue({ sort: () => ({ lean: () => ({ exec: async () => null }) }), lean: () => ({ exec: async () => null }) } as never);
    const created = paymentDoc({ status: "initiated" });
    vi.spyOn(Payment, "create").mockResolvedValue([created] as never);
    const updateSpy = vi.spyOn(Payment, "updateOne").mockReturnValue({ exec: async () => ({}) } as never);
    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    vi.spyOn(gateway, "initiateSslCommerzSession").mockRejectedValue(new Error("timeout"));
    const { paymentService } = await import("../modules/payments/payment.service");

    await expect(paymentService.initiateForParcel({ parcelId: String(parcelId) } as never, { userId: String(customerId), role: "customer" } as never)).rejects.toThrow("timeout");
    expect(updateSpy).toHaveBeenCalled();
    const update = ((updateSpy.mock.calls[0] as unknown[] | undefined)?.[1] ?? {}) as { $set?: { status?: string } };
    expect(update.$set?.status).toBe("failed");
  });

  it("settles payment as paid only after valid server-side validation", async () => {
    const tx = await import("../utils/mongo-transaction");
    vi.spyOn(tx, "runInTransaction").mockImplementation((async (fn: (session: unknown) => unknown) => fn({})) as never);
    const { Payment } = await import("../modules/payments/payment.model");
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { ParcelEvent } = await import("../modules/parcels/parcel-event.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const gateway = await import("../modules/payments/sslcommerz.client");
    const pDoc = paymentDoc({ status: "pending" });
    const parcel = { ...parcelDoc(), save: vi.fn(async () => parcel) } as unknown as Record<string, unknown> & { save: () => Promise<unknown>; paymentStatus?: string };
    vi.spyOn(Payment, "findOne").mockImplementation(((q: Record<string, unknown>) => {
      if (q?.tranId && q?.status === "paid") return { session: () => ({ lean: () => ({ exec: async () => null }) }) } as never;
      if (q?.tranId) return { session: () => ({ exec: async () => pDoc, lean: () => ({ exec: async () => pDoc }) }), lean: () => ({ exec: async () => pDoc }) } as never;
      return { session: () => ({ lean: () => ({ exec: async () => null }) }), lean: () => ({ exec: async () => null }) } as never;
    }) as unknown as typeof Payment.findOne);
    vi.spyOn(Parcel, "findById").mockReturnValue({ session: () => ({ exec: async () => parcel }) } as never);
    vi.spyOn(ParcelEvent, "create").mockResolvedValue([{}] as never);
    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    vi.spyOn(gateway, "validateSslCommerzTransaction").mockResolvedValue({ status: "VALID", tran_id: pDoc.tranId, val_id: "VAL123", amount: "120.00", currency: "BDT" } as never);
    const { paymentService } = await import("../modules/payments/payment.service");

    const result = await paymentService.handleGatewayNotification({ tran_id: pDoc.tranId, val_id: "VAL123", amount: "120.00", currency: "BDT", status: "VALID" } as never, "ipn");

    expect(result.kind).not.toBe("ignored");
    expect((result as { result?: string }).result).toBe("success");
    expect(pDoc.status).toBe("paid");
    expect(parcel.paymentStatus).toBe("paid");
  });

  it("rejects amount mismatch validation and does not mark paid", async () => {
    const tx = await import("../utils/mongo-transaction");
    vi.spyOn(tx, "runInTransaction").mockImplementation((async (fn: (session: unknown) => unknown) => fn({})) as never);
    const { Payment } = await import("../modules/payments/payment.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const gateway = await import("../modules/payments/sslcommerz.client");
    const pDoc = paymentDoc({ status: "pending" });
    vi.spyOn(Payment, "findOne").mockReturnValue({ lean: () => ({ exec: async () => pDoc }) } as never);
    const invalidSpy = vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    vi.spyOn(gateway, "validateSslCommerzTransaction").mockResolvedValue({ status: "VALID", tran_id: pDoc.tranId, val_id: "VAL123", amount: "1.00", currency: "BDT" } as never);
    const { paymentService } = await import("../modules/payments/payment.service");

    const result = await paymentService.handleGatewayNotification({ tran_id: pDoc.tranId, val_id: "VAL123", amount: "1.00", currency: "BDT", status: "VALID" } as never, "ipn");
    expect(result.kind).toBe("ignored");
    expect(pDoc.status).toBe("pending");
    expect(invalidSpy).toHaveBeenCalled();
  });

  it("is idempotent for duplicate paid notifications", async () => {
    const { Payment } = await import("../modules/payments/payment.model");
    const paid = paymentDoc({ status: "paid", paidAt: new Date() });
    vi.spyOn(Payment, "findOne").mockReturnValue({ lean: () => ({ exec: async () => paid }) } as never);
    const { paymentService } = await import("../modules/payments/payment.service");
    const result = await paymentService.handleGatewayNotification({ tran_id: paid.tranId, val_id: "VAL123", amount: "120.00", currency: "BDT", status: "VALID" } as never, "ipn");
    expect(result.kind).toBe("noop");
    expect((result as { result?: string }).result).toBe("success");
  });
});
