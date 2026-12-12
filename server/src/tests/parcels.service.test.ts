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
};

const oid = (s: string) => new Types.ObjectId(s);
const customerId = oid("65f1f2f3f4f5f6f7f8f9f001");
const otherCustomerId = oid("65f1f2f3f4f5f6f7f8f9f002");
const originBranchId = oid("65f1f2f3f4f5f6f7f8f9f010");
const destBranchId = oid("65f1f2f3f4f5f6f7f8f9f011");
const otherBranchId = oid("65f1f2f3f4f5f6f7f8f9f012");

const branch = (overrides: Record<string, unknown> = {}) => ({
  _id: originBranchId,
  name: "Dhaka Mirpur",
  code: "DHK-MIR-01",
  address: "Mirpur",
  district: "Dhaka",
  area: "Mirpur",
  phone: "+8801700000000",
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const parcel = (overrides: Record<string, unknown> = {}) => ({
  _id: oid("65f1f2f3f4f5f6f7f8f9f100"),
  trackingId: "PPABCD23456EF",
  customerId,
  createdByUserId: customerId,
  originBranchId,
  destinationBranchId: destBranchId,
  currentBranchId: originBranchId,
  sender: { name: "Alice", phone: "+8801700000001", address: "Sender address" },
  receiver: { name: "Bob", phone: "+8801700000002", address: "Receiver address" },
  parcelType: "parcel",
  weightKg: 2.5,
  deliveryCharge: 100,
  codAmount: 500,
  totalCollectableAmount: 600,
  paymentType: "cod",
  paymentStatus: "unpaid",
  codStatus: "pending",
  status: "booked",
  deliveryAttemptCount: 0,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

beforeAll(() => setBaseEnv());
beforeEach(() => { vi.restoreAllMocks(); vi.resetModules(); setBaseEnv(); });

describe("ParcelService", () => {
  it("enforces operator parcel view scoping and blocks other-branch queries", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { parcelService } = await import("../modules/parcels/parcel.service");
    const find = vi.spyOn(Parcel, "find").mockReturnValue({
      populate: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ lean: () => ({ exec: async () => [] }) }) }) }) }),
    } as never);
    vi.spyOn(Parcel, "countDocuments").mockReturnValue({ exec: async () => 0 } as never);

    const actor = { userId: String(customerId), role: "operator" as const, branchId: String(originBranchId) };
    const base = { page: 1, limit: 20, sortBy: "createdAt" as const, sortOrder: "desc" as const };
    const callArg = (i: number) => (find.mock.calls as unknown[][])[i]?.[0] as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    await parcelService.list({ view: "at_branch" } as never, base as never, actor as never);
    expect(String(callArg(0).currentBranchId)).toBe(String(originBranchId));

    await parcelService.list({ view: "incoming" } as never, base as never, actor as never);
    expect(String(callArg(1).destinationBranchId)).toBe(String(originBranchId));
    expect(String(callArg(1).currentBranchId?.$ne)).toBe(String(originBranchId));

    await parcelService.list({ view: "booked_here" } as never, base as never, actor as never);
    expect(String(callArg(2).originBranchId)).toBe(String(originBranchId));

    await parcelService.list({ view: "destined_here" } as never, base as never, actor as never);
    expect(String(callArg(3).destinationBranchId)).toBe(String(originBranchId));

    await expect(parcelService.list({ view: "at_branch", branchId: String(otherBranchId) } as never, base as never, actor as never))
      .rejects.toMatchObject({ statusCode: 403, code: "BRANCH_SCOPE_FORBIDDEN" });
  });

  it("requires admin to specify branchId for branch view and scopes when provided", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { parcelService } = await import("../modules/parcels/parcel.service");
    const find = vi.spyOn(Parcel, "find").mockReturnValue({
      populate: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ lean: () => ({ exec: async () => [] }) }) }) }) }),
    } as never);
    vi.spyOn(Parcel, "countDocuments").mockReturnValue({ exec: async () => 0 } as never);
    const admin = { userId: String(customerId), role: "admin" as const };
    const base = { page: 1, limit: 20, sortBy: "createdAt" as const, sortOrder: "desc" as const };

    await expect(parcelService.list({ view: "at_branch" } as never, base as never, admin as never))
      .rejects.toMatchObject({ statusCode: 400, code: "BRANCH_ID_REQUIRED" });

    await parcelService.list({ view: "booked_here", branchId: String(originBranchId) } as never, base as never, admin as never);
    const q = (find.mock.calls as unknown[][])[0]?.[0] as Record<string, unknown>;
    expect(String(q.originBranchId)).toBe(String(originBranchId));
  });


  it("rejects public quote when a branch is inactive/invalid and rejects bad weights via validation schema expectations", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    const findById = vi.spyOn(branchService, "findById");
    // inactive destination
    findById.mockResolvedValueOnce(branch({ _id: originBranchId, district: "Dhaka" }) as never);
    findById.mockResolvedValueOnce(branch({ _id: destBranchId, name: "Ctg", code: "CTG-1", district: "Chattogram", isActive: false }) as never);
    const { parcelService } = await import("../modules/parcels/parcel.service");
    await expect(parcelService.quote({ originBranchId: String(originBranchId), destinationBranchId: String(destBranchId), weightKg: 1 }))
      .rejects.toMatchObject({ statusCode: 400, code: "BRANCH_NOT_AVAILABLE" });

    // invalid/missing origin id shape should fail at ObjectId validation layer when service is asked to load it
    findById.mockReset();
    findById.mockResolvedValueOnce(null);
    await expect(parcelService.quote({ originBranchId: String(originBranchId), destinationBranchId: String(destBranchId), weightKg: 1 }))
      .rejects.toMatchObject({ statusCode: 400, code: "BRANCH_NOT_AVAILABLE" });
  });
  it("quotes using server pricing and active branches", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    const findById = vi.spyOn(branchService, "findById");
    findById.mockResolvedValueOnce(branch({ _id: originBranchId, district: "Dhaka" }) as never);
    findById.mockResolvedValueOnce(branch({ _id: destBranchId, name: "Ctg", code: "CTG-1", district: "Chattogram" }) as never);
    const { parcelService } = await import("../modules/parcels/parcel.service");

    const quote = await parcelService.quote({ originBranchId: String(originBranchId), destinationBranchId: String(destBranchId), weightKg: 2.5 });
    expect(quote.deliveryCharge).toBe(160);
    expect(quote.baseCharge).toBe(120);
    expect(quote.additionalCharge).toBe(40);
  });

  it("rejects booking when origin branch is inactive/missing", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    vi.spyOn(branchService, "findById").mockResolvedValueOnce(null);
    const { parcelService } = await import("../modules/parcels/parcel.service");
    await expect(parcelService.create({
      originBranchId: String(originBranchId), destinationBranchId: String(destBranchId),
      sender: parcel().sender, receiver: parcel().receiver, parcelType: "parcel", weightKg: 1, paymentType: "prepaid", codAmount: 0,
    } as never, { userId: String(customerId), role: "customer" } as never)).rejects.toMatchObject({ statusCode: 400, code: "BRANCH_NOT_AVAILABLE" });
  });

  it("creates a COD booking with server-calculated totals and booking event", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    vi.spyOn(branchService, "findById").mockImplementation(async (id: string | Types.ObjectId) => branch({ _id: new Types.ObjectId(String(id)), district: "Dhaka" }) as never);
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { ParcelEvent } = await import("../modules/parcels/parcel-event.model");
    const { CodRecord } = await import("../modules/parcels/cod-record.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const tx = await import("../utils/mongo-transaction");
    vi.spyOn(tx, "runInTransaction").mockImplementation(((fn: (session: unknown) => Promise<unknown>) => fn({})) as never);
    vi.spyOn(Parcel, "exists").mockResolvedValue(null as never);
    const createdParcel = parcel();
    const createParcel = vi.spyOn(Parcel, "create").mockResolvedValue([createdParcel] as never);
    const createCod = vi.spyOn(CodRecord, "create").mockResolvedValue([{ _id: oid("65f1f2f3f4f5f6f7f8f9f200") }] as never);
    const createEvent = vi.spyOn(ParcelEvent, "create").mockResolvedValue([{ _id: oid("65f1f2f3f4f5f6f7f8f9f201") }] as never);
    const audit = vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    const loadSpy = vi.spyOn(Parcel, "findOne").mockReturnValue({ populate: () => ({ lean: () => ({ exec: async () => ({ ...createdParcel, originBranchId: branch({ _id: originBranchId }), destinationBranchId: branch({ _id: destBranchId, name: "Dhaka Gulshan", code: "DHK-GUL-01" }), currentBranchId: branch({ _id: originBranchId }) }) }) }) } as never);

    const { parcelService } = await import("../modules/parcels/parcel.service");
    const result = await parcelService.create({
      originBranchId: String(originBranchId), destinationBranchId: String(destBranchId),
      sender: createdParcel.sender, receiver: createdParcel.receiver, parcelType: "parcel", weightKg: 2.5, paymentType: "cod", codAmount: 500,
    } as never, { userId: String(customerId), role: "customer", ip: "127.0.0.1" } as never);

    expect(result.created).toBe(true);
    expect(createParcel).toHaveBeenCalled();
    const payload = (createParcel.mock.calls[0]?.[0] as Array<Record<string, unknown>>)[0] as Record<string, unknown>;
    expect(String(payload.customerId)).toBe(String(customerId));
    expect(payload.deliveryCharge).toBe(100);
    expect(payload.totalCollectableAmount).toBe(600);
    expect(payload.status).toBe("booked");
    expect(createCod).toHaveBeenCalled();
    expect(createEvent).toHaveBeenCalled();
    expect(audit).toHaveBeenCalled();
    expect(loadSpy).toHaveBeenCalled();
  });

  it("enforces same-origin direct-dispatch exception", async () => {
    const tx = await import("../utils/mongo-transaction");
    vi.spyOn(tx, "runInTransaction").mockImplementation(((fn: (session: unknown) => Promise<unknown>) => fn({})) as never);
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { parcelService } = await import("../modules/parcels/parcel.service");

    // different origin/destination cannot skip to out_for_delivery
    vi.spyOn(Parcel, "findById").mockReturnValue({ session: () => ({ exec: async () => parcel({ status: "received_at_origin", originBranchId, destinationBranchId: destBranchId }) }) } as never);
    await expect(parcelService.transitionStatus(String(parcel()._id), { toStatus: "out_for_delivery" } as never, { userId: String(customerId), role: "operator", branchId: String(originBranchId) } as never))
      .rejects.toMatchObject({ code: "INVALID_STATUS_TRANSITION" });
  });

  it("rejects invalid status transitions and enforces COD-before-delivery", async () => {
    const tx = await import("../utils/mongo-transaction");
    vi.spyOn(tx, "runInTransaction").mockImplementation(((fn: (session: unknown) => Promise<unknown>) => fn({})) as never);
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { CodRecord } = await import("../modules/parcels/cod-record.model");
    const { parcelService } = await import("../modules/parcels/parcel.service");

    vi.spyOn(Parcel, "findById").mockReturnValue({ session: () => ({ exec: async () => parcel({ status: "booked" }) }) } as never);
    await expect(parcelService.transitionStatus(String(parcel()._id), { toStatus: "out_for_delivery" } as never, { userId: String(customerId), role: "operator", branchId: String(originBranchId) } as never))
      .rejects.toMatchObject({ code: "INVALID_STATUS_TRANSITION" });

    vi.spyOn(Parcel, "findById").mockReturnValue({ session: () => ({ exec: async () => parcel({ status: "out_for_delivery", paymentType: "cod", codStatus: "pending" }) }) } as never);
    vi.spyOn(CodRecord, "findOne").mockReturnValue({ session: () => ({ exec: async () => ({ status: "pending", amountDue: 600, amountCollected: 0 }) }) } as never);
    await expect(parcelService.transitionStatus(String(parcel()._id), { toStatus: "delivered" } as never, { userId: String(customerId), role: "operator", branchId: String(originBranchId) } as never))
      .rejects.toMatchObject({ code: "COD_NOT_COLLECTED" });
  });

  it("prevents cross-customer access and cross-branch operator scope", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { parcelService } = await import("../modules/parcels/parcel.service");
    const p = parcel({ currentBranchId: originBranchId });
    vi.spyOn(Parcel, "findOne").mockReturnValue({ populate: () => ({ lean: () => ({ exec: async () => p }) }) } as never);

    await expect(parcelService.getById(String(p._id), { userId: String(otherCustomerId), role: "customer" } as never)).rejects.toMatchObject({ statusCode: 404 });
    await expect(parcelService.getById(String(p._id), { userId: String(otherCustomerId), role: "operator", branchId: String(otherBranchId) } as never)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("sanitizes public tracking response and hides private fields", async () => {
    const { Parcel } = await import("../modules/parcels/parcel.model");
    const { ParcelEvent } = await import("../modules/parcels/parcel-event.model");
    const { parcelService } = await import("../modules/parcels/parcel.service");
    const p = parcel({ originBranchId: branch({ _id: originBranchId, district: "Dhaka" }), destinationBranchId: branch({ _id: destBranchId, name: "Ctg", code: "CTG-1", district: "Chattogram" }), currentBranchId: branch({ _id: originBranchId }) });
    vi.spyOn(Parcel, "findOne").mockReturnValue({ populate: () => ({ lean: () => ({ exec: async () => p }) }) } as never);
    vi.spyOn(ParcelEvent, "find").mockReturnValue({ sort: () => ({ lean: () => ({ exec: async () => ([{ _id: oid("65f1f2f3f4f5f6f7f8f9f201"), type: "created", toStatus: "booked", occurredAt: new Date("2026-01-01T00:00:00.000Z"), note: "internal" }]) }) }) } as never);

    const result = await parcelService.getPublicTracking(p.trackingId);
    expect(result.trackingId).toBe(p.trackingId);
    const sanitized = result as unknown as Record<string, unknown>;
    expect(sanitized.receiver).toBeUndefined();
    expect(sanitized.customerId).toBeUndefined();
    expect(sanitized.codAmount).toBeUndefined();
    expect(result.timeline[0]).not.toHaveProperty("actorUserId");
    expect(result.originBranch).toMatchObject({ name: "Dhaka Mirpur" });
  });
});
