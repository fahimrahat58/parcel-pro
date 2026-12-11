import test from "node:test";
import assert from "node:assert/strict";
import { bookingSchema, trackingSchema, cancelParcelSchema, collectCodSchema } from "../src/schemas/parcel.ts";

test("booking schema validates required fields and COD rules", () => {
  const base = {
    originBranchId: "65f1f2f3f4f5f6f7f8f9f0a1",
    destinationBranchId: "65f1f2f3f4f5f6f7f8f9f0a2",
    parcelType: "parcel",
    weightKg: 1.5,
    paymentType: "cod",
    codAmount: 500,
    sender: { name: "Alice", phone: "+8801700000000", address: "Sender address line" },
    receiver: { name: "Bob", phone: "+8801800000000", address: "Receiver address line" },
  };
  assert.equal(bookingSchema.safeParse(base).success, true);

  const prepaidWithCod = bookingSchema.safeParse({ ...base, paymentType: "prepaid", codAmount: 100 });
  assert.equal(prepaidWithCod.success, false);

  const badWeight = bookingSchema.safeParse({ ...base, weightKg: 0 });
  assert.equal(badWeight.success, false);

  const missingReceiverPhone = bookingSchema.safeParse({ ...base, receiver: { ...base.receiver, phone: "12" } });
  assert.equal(missingReceiverPhone.success, false);
});

test("tracking schema normalizes and validates tracking IDs", () => {
  const ok = trackingSchema.safeParse({ trackingId: " ppabcd2345ef " });
  assert.equal(ok.success, true);
  if (ok.success) assert.equal(ok.data.trackingId, "PPABCD2345EF");
  assert.equal(trackingSchema.safeParse({ trackingId: "ABC123" }).success, false);
});

test("cancel/collect schemas enforce basic constraints", () => {
  assert.equal(cancelParcelSchema.safeParse({ reason: "No" }).success, false);
  assert.equal(cancelParcelSchema.safeParse({ reason: "Customer requested cancellation" }).success, true);
  assert.equal(collectCodSchema.safeParse({ amountCollected: 0 }).success, false);
  assert.equal(collectCodSchema.safeParse({ amountCollected: 620 }).success, true);
});
