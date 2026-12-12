import { describe, expect, it } from "vitest";
import { calculateDeliveryCharge, calculateTotalCollectableAmount } from "../modules/parcels/parcel-pricing";
import { generateTrackingId, TRACKING_ID_PATTERN, normalizeTrackingId } from "../modules/parcels/parcel-tracking-id";
import { canCancelParcel, getAllowedForwardTransitions, isForwardTransitionAllowed } from "../modules/parcels/parcel.state-machine";
import { createParcelSchema, quoteParcelSchema, transitionParcelStatusSchema } from "../modules/parcels/parcel.validation";

describe("Parcel pricing", () => {
  it("charges Dhaka->Dhaka base and adds per extra kg/fraction", () => {
    expect(calculateDeliveryCharge({ originDistrict: "Dhaka", destinationDistrict: "dhaka", weightKg: 1 }).deliveryCharge).toBe(60);
    expect(calculateDeliveryCharge({ originDistrict: "Dhaka", destinationDistrict: "Dhaka", weightKg: 2 }).deliveryCharge).toBe(80);
    expect(calculateDeliveryCharge({ originDistrict: "Dhaka", destinationDistrict: "Dhaka", weightKg: 2.1 }).deliveryCharge).toBe(100);
  });

  it("charges other-route base and fractional kg", () => {
    expect(calculateDeliveryCharge({ originDistrict: "Dhaka", destinationDistrict: "Chattogram", weightKg: 1 }).deliveryCharge).toBe(120);
    expect(calculateDeliveryCharge({ originDistrict: "Khulna", destinationDistrict: "Dhaka", weightKg: 2.5 }).deliveryCharge).toBe(160);
  });

  it("calculates COD total collectable as delivery + COD amount", () => {
    expect(calculateTotalCollectableAmount(120, 500)).toBe(620);
  });
});

describe("Tracking IDs", () => {
  it("generates normalized unique-looking IDs", () => {
    const id = generateTrackingId();
    expect(id).toMatch(TRACKING_ID_PATTERN);
    expect(normalizeTrackingId(" ppabcd23456ef ")).toBe("PPABCD23456EF");
  });
});

describe("Parcel state machine", () => {
  it("allows the documented forward transitions and same-origin exception", () => {
    expect(getAllowedForwardTransitions("booked")).toEqual(["received_at_origin"]);
    expect(getAllowedForwardTransitions("received_at_origin")).toEqual(["in_transit", "out_for_delivery"]);
    expect(getAllowedForwardTransitions("out_for_delivery")).toEqual(["delivered", "delivery_failed"]);
    expect(getAllowedForwardTransitions("delivery_failed")).toEqual(["out_for_delivery"]);
    expect(isForwardTransitionAllowed("delivered", "out_for_delivery")).toBe(false);
  });

  it("enforces cancellation boundaries by role", () => {
    expect(canCancelParcel("customer", "booked", true)).toBe(true);
    expect(canCancelParcel("customer", "received_at_origin", true)).toBe(false);
    expect(canCancelParcel("customer", "booked", false)).toBe(false);
    expect(canCancelParcel("operator", "in_transit", false)).toBe(true);
    expect(canCancelParcel("operator", "out_for_delivery", false)).toBe(false);
    expect(canCancelParcel("admin", "out_for_delivery", false)).toBe(true);
    expect(canCancelParcel("admin", "delivered", false)).toBe(false);
  });
});

describe("Parcel validation", () => {
  it("rejects client pricing/status/owner fields via strict schema and validates weight", () => {
    const bad = quoteParcelSchema.safeParse({ originBranchId: "x", destinationBranchId: "y", weightKg: 0 });
    expect(bad.success).toBe(false);
    expect(quoteParcelSchema.safeParse({ originBranchId: "65f1f2f3f4f5f6f7f8f9f0a1", destinationBranchId: "65f1f2f3f4f5f6f7f8f9f0a2", weightKg: -1 }).success).toBe(false);
    expect(quoteParcelSchema.safeParse({ originBranchId: "65f1f2f3f4f5f6f7f8f9f0a1", destinationBranchId: "65f1f2f3f4f5f6f7f8f9f0a2", weightKg: "abc" }).success).toBe(false);
    expect(quoteParcelSchema.safeParse({ originBranchId: "65f1f2f3f4f5f6f7f8f9f0a1", destinationBranchId: "65f1f2f3f4f5f6f7f8f9f0a2", weightKg: 50.1 }).success).toBe(false);
    expect(quoteParcelSchema.safeParse({ originBranchId: "not-an-id", destinationBranchId: "65f1f2f3f4f5f6f7f8f9f0a2", weightKg: 1 }).success).toBe(false);
    expect(quoteParcelSchema.safeParse({ originBranchId: "65f1f2f3f4f5f6f7f8f9f0a1", destinationBranchId: "65f1f2f3f4f5f6f7f8f9f0a2", weightKg: 2.5, deliveryCharge: 1 }).success).toBe(false);

    const badCreate = createParcelSchema.safeParse({
      originBranchId: "65f1f2f3f4f5f6f7f8f9f0a1",
      destinationBranchId: "65f1f2f3f4f5f6f7f8f9f0a2",
      sender: { name: "A", phone: "+8801700000000", address: "Addr 1" },
      receiver: { name: "B", phone: "+8801800000000", address: "Addr 2" },
      weightKg: 1,
      paymentType: "prepaid",
      codAmount: 0,
      deliveryCharge: 999,
      customerId: "hack",
      status: "delivered",
    } as unknown);
    expect(badCreate.success).toBe(false);
  });

  it("requires delivery failure note and blocks cancelled transition via status endpoint", () => {
    expect(transitionParcelStatusSchema.safeParse({ toStatus: "delivery_failed" }).success).toBe(false);
    expect(transitionParcelStatusSchema.safeParse({ toStatus: "delivery_failed", note: "Receiver unavailable" }).success).toBe(true);
    expect(transitionParcelStatusSchema.safeParse({ toStatus: "cancelled", note: "x" }).success).toBe(false);
  });

  it("rejects COD amount for prepaid parcels", () => {
    const res = createParcelSchema.safeParse({
      originBranchId: "65f1f2f3f4f5f6f7f8f9f0a1",
      destinationBranchId: "65f1f2f3f4f5f6f7f8f9f0a2",
      sender: { name: "Alice", phone: "+8801700000000", address: "Sender address" },
      receiver: { name: "Bob", phone: "+8801800000000", address: "Receiver address" },
      parcelType: "parcel",
      weightKg: 1,
      paymentType: "prepaid",
      codAmount: 100,
    });
    expect(res.success).toBe(false);
  });
});
