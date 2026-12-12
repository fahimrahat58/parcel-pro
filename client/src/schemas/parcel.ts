import { z } from "zod";

export const parcelContactSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100, "Name must be at most 100 characters"),
  phone: z.string().trim().min(5, "Phone must be at least 5 characters").max(30, "Phone must be at most 30 characters").regex(/^[0-9+\-\s()]+$/, "Use a valid phone number"),
  address: z.string().trim().min(5, "Address must be at least 5 characters").max(500, "Address must be at most 500 characters"),
});

export const bookingSchema = z.object({
  originBranchId: z.string().trim().min(1, "Origin branch is required"),
  destinationBranchId: z.string().trim().min(1, "Destination branch is required"),
  parcelType: z.enum(["document", "parcel", "fragile", "electronics", "other"]),
  weightKg: z.coerce.number().positive("Weight must be greater than 0").max(50, "Weight must be 50 kg or less"),
  paymentType: z.enum(["prepaid", "cod"]),
  codAmount: z.coerce.number().int("COD amount must be a whole BDT amount").min(0, "COD amount cannot be negative").max(1000000, "COD amount is too large").default(0),
  sender: parcelContactSchema,
  receiver: parcelContactSchema,
}).superRefine((v, ctx) => {
  if (v.paymentType === "prepaid" && v.codAmount !== 0) {
    ctx.addIssue({ code: "custom", path: ["codAmount"], message: "COD amount must be 0 for prepaid parcels" });
  }
});
export type BookingValues = z.infer<typeof bookingSchema>;

export const trackingSchema = z.object({
  trackingId: z
    .string()
    .trim()
    .min(1, "Tracking ID is required")
    .transform((v) => v.toUpperCase())
    .refine((v) => /^PP[A-Z0-9]{10}$/.test(v), "Tracking ID must look like PPABCD2345EF"),
});
export type TrackingValues = z.infer<typeof trackingSchema>;

export const cancelParcelSchema = z.object({
  reason: z.string().trim().min(3, "Reason must be at least 3 characters").max(500, "Reason must be at most 500 characters"),
});
export type CancelParcelValues = z.infer<typeof cancelParcelSchema>;

export const collectCodSchema = z.object({
  amountCollected: z.coerce.number().int("Amount must be a whole BDT amount").positive("Amount must be greater than 0").max(1000000, "Amount is too large"),
});
export type CollectCodValues = z.infer<typeof collectCodSchema>;

export const publicQuoteSchema = z.object({
  originBranchId: z.string().trim().min(1, "Origin branch is required"),
  destinationBranchId: z.string().trim().min(1, "Destination branch is required"),
  weightKg: z.coerce.number().positive("Weight must be greater than 0").max(50, "Weight must be 50 kg or less"),
});
export type PublicQuoteValues = z.infer<typeof publicQuoteSchema>;
