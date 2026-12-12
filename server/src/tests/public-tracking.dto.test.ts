import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";

const oid = (v: string) => new Types.ObjectId(v);

const makeParcel = (overrides: Record<string, unknown> = {}) => {
  const originBranchId = oid("65f1f2f3f4f5f6f7f8f9f0b1");
  const destBranchId = oid("65f1f2f3f4f5f6f7f8f9f0b2");
  return {
    _id: oid("65f1f2f3f4f5f6f7f8f9f0c1"),
    trackingId: "PPABCD23456EF",
    customerId: oid("65f1f2f3f4f5f6f7f8f9f0d1"),
    createdByUserId: oid("65f1f2f3f4f5f6f7f8f9f0d1"),
    originBranchId: { _id: originBranchId, name: "Dhaka Mirpur", code: "DHK-MIR-01", district: "Dhaka", area: "Mirpur" },
    destinationBranchId: { _id: destBranchId, name: "Ctg GEC", code: "CTG-GEC-01", district: "Chattogram", area: "GEC" },
    currentBranchId: { _id: originBranchId, name: "Dhaka Mirpur", code: "DHK-MIR-01", district: "Dhaka", area: "Mirpur" },
    sender: { name: "S", phone: "01700000000", address: "Secret Sender Address" },
    receiver: { name: "R", phone: "01800000000", address: "Secret Receiver Address" },
    parcelType: "parcel",
    weightKg: 1,
    deliveryCharge: 60,
    codAmount: 0,
    totalCollectableAmount: 60,
    paymentType: "prepaid",
    paymentStatus: "paid",
    codStatus: "not_applicable",
    status: "in_transit",
    deliveryAttemptCount: 0,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-02T00:00:00.000Z"),
    ...overrides,
  };
};

beforeAll(() => {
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
});

beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("Public tracking DTO (BR-7.7)", () => {
  it("returns required public fields and omits private/internal fields", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { ParcelEvent } = await import("../modules/parcels/parcel-event.model");
    const { parcelService } = await import("../modules/parcels/parcel.service");
    const p = makeParcel();
    vi.spyOn(Parcel, "findOne").mockReturnValue({ populate: () => ({ lean: () => ({ exec: async () => p }) }) } as never);
    vi.spyOn(ParcelEvent, "find").mockReturnValue({
      sort: () => ({ lean: () => ({ exec: async () => ([
        { _id: oid("65f1f2f3f4f5f6f7f8f9f201"), type: "created", toStatus: "booked", occurredAt: new Date("2026-01-01T00:00:00.000Z"), note: "internal note", actorUserId: oid("65f1f2f3f4f5f6f7f8f9f0d1"), actorRole: "customer", metadata: { secret: "x" } },
        { _id: oid("65f1f2f3f4f5f6f7f8f9f202"), type: "status_changed", toStatus: "in_transit", occurredAt: new Date("2026-01-01T01:00:00.000Z"), actorUserId: oid("65f1f2f3f4f5f6f7f8f9f0e1"), actorRole: "operator" },
      ]) }) }),
    } as never);

    const result = await parcelService.getPublicTracking(p.trackingId);
    const dto = result as unknown as Record<string, unknown>;

    // Required public fields (brief 7.7)
    expect(result.trackingId).toBe(p.trackingId);
    expect(result.status).toBe("in_transit");
    expect(result.statusLabel).toBeTruthy();
    expect(result.bookingDate).toEqual(p.createdAt);
    expect(result.originBranch).toMatchObject({ name: "Dhaka Mirpur", district: "Dhaka", area: "Mirpur" });
    expect(result.destinationBranch).toMatchObject({ name: "Ctg GEC", district: "Chattogram", area: "GEC" });
    expect(result.currentBranch).toMatchObject({ name: "Dhaka Mirpur", district: "Dhaka", area: "Mirpur" });
    expect(result.timeline).toHaveLength(2);
    expect(result.timeline[0]).toMatchObject({ type: "created", status: "booked" });

    // No reliable estimate stored in system => must not fabricate
    expect(dto.estimatedDeliveryDate).toBeUndefined();

    // Forbidden/private/internal fields must never be exposed
    for (const forbidden of ["sender", "receiver", "customerId", "createdByUserId", "originBranchId", "destinationBranchId", "currentBranchId", "paymentStatus", "paymentType", "codAmount", "totalCollectableAmount", "deliveryCharge", "codStatus", "cancelReason", "deliveryAttemptCount"]) {
      expect(dto[forbidden]).toBeUndefined();
    }
    for (const event of result.timeline as unknown as Array<Record<string, unknown>>) {
      for (const forbidden of ["actorUserId", "actorRole", "note", "metadata", "branchId", "source", "trackingId", "parcelId"]) {
        expect(event[forbidden]).toBeUndefined();
      }
    }
    // Ensure no address/phone/email/staff identity strings leak in serialized JSON
    const json = JSON.stringify(result);
    expect(json).not.toContain("Secret Sender Address");
    expect(json).not.toContain("Secret Receiver Address");
    expect(json).not.toContain("01700000000");
    expect(json).not.toContain("01800000000");
    expect(json).not.toContain("customerId");
    expect(json).not.toContain("actorUserId");
  });
});
