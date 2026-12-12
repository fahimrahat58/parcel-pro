import { z } from "zod";
import {
  PARCEL_COD_STATUSES,
  PARCEL_LIST_SORT_FIELDS,
  PARCEL_PAYMENT_STATUSES,
  PARCEL_PAYMENT_TYPES,
  PARCEL_PRICING,
  PARCEL_STATUSES,
  PARCEL_TYPES,
} from "./parcel.constant";

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Must be a valid ObjectId");

const nameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(100, "Name must be at most 100 characters");

const phoneSchema = z
  .string()
  .trim()
  .min(5, "Phone must be at least 5 characters")
  .max(30, "Phone must be at most 30 characters")
  .regex(/^[0-9+\-\s()]+$/, "Phone may contain numbers, spaces, +, -, and parentheses only");

const addressSchema = z
  .string()
  .trim()
  .min(5, "Address must be at least 5 characters")
  .max(500, "Address must be at most 500 characters");

const contactSchema = z.strictObject({
  name: nameSchema,
  phone: phoneSchema,
  address: addressSchema,
});

export const parcelIdParamsSchema = z.strictObject({
  id: objectIdSchema,
});

export const trackingIdParamsSchema = z.strictObject({
  trackingId: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(/^PP[A-Z0-9]{10}$/, "Invalid tracking ID format")),
});

export const quoteParcelSchema = z.strictObject({
  originBranchId: objectIdSchema,
  destinationBranchId: objectIdSchema,
  weightKg: z
    .number()
    .finite()
    .positive("Weight must be greater than 0")
    .max(PARCEL_PRICING.maxWeightKg, `Weight must be at most ${PARCEL_PRICING.maxWeightKg} kg`)
    .transform((value) => Math.round(value * 100) / 100),
});

export const createParcelSchema = z
  .strictObject({
    originBranchId: objectIdSchema,
    destinationBranchId: objectIdSchema,
    sender: contactSchema,
    receiver: contactSchema,
    parcelType: z.enum(PARCEL_TYPES).default("parcel"),
    weightKg: z
      .number()
      .finite()
      .positive("Weight must be greater than 0")
      .max(PARCEL_PRICING.maxWeightKg, `Weight must be at most ${PARCEL_PRICING.maxWeightKg} kg`)
      .transform((value) => Math.round(value * 100) / 100),
    paymentType: z.enum(PARCEL_PAYMENT_TYPES),
    codAmount: z
      .number()
      .int("COD amount must be a whole BDT amount")
      .min(0, "COD amount cannot be negative")
      .max(PARCEL_PRICING.maxCodAmount, `COD amount must be at most ${PARCEL_PRICING.maxCodAmount}`)
      .default(0),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.paymentType === "prepaid" && value.codAmount !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["codAmount"],
        message: "codAmount must be 0 for prepaid parcels",
      });
    }
  });

export const listParcelsQuerySchema = z
  .strictObject({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sortBy: z.enum(PARCEL_LIST_SORT_FIELDS).default("createdAt"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
    status: z.enum(PARCEL_STATUSES).optional(),
    paymentStatus: z.enum(PARCEL_PAYMENT_STATUSES).optional(),
    codStatus: z.enum(PARCEL_COD_STATUSES).optional(),
    branchId: objectIdSchema.optional(),
    view: z.enum(["at_branch", "incoming", "booked_here", "destined_here"]).optional(),
    search: z.string().trim().min(1).max(120).optional(),
    fromDate: z.coerce.date().optional(),
    toDate: z.coerce.date().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.fromDate && value.toDate && value.fromDate > value.toDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toDate"],
        message: "toDate must be on or after fromDate",
      });
    }
  });

export const listParcelEventsQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const transitionParcelStatusSchema = z
  .strictObject({
    toStatus: z
      .enum(PARCEL_STATUSES)
      .refine((value) => value !== "cancelled", {
        message: "Use the cancellation endpoint to cancel a parcel",
      }),
    note: z.string().trim().max(1000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.toStatus === "delivery_failed" && !value.note) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["note"],
        message: "A delivery failure reason is required",
      });
    }
  });

export const cancelParcelSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .min(3, "Cancellation reason must be at least 3 characters")
    .max(500, "Cancellation reason must be at most 500 characters"),
});

export const collectCodSchema = z.strictObject({
  amountCollected: z
    .number()
    .int("Collected amount must be a whole BDT amount")
    .positive("Collected amount must be greater than 0")
    .max(PARCEL_PRICING.maxCodAmount, `Collected amount must be at most ${PARCEL_PRICING.maxCodAmount}`),
});

export type QuoteParcelInput = z.infer<typeof quoteParcelSchema>;
export type CreateParcelInput = z.infer<typeof createParcelSchema>;
export type ListParcelsQuery = z.infer<typeof listParcelsQuerySchema>;
export type ListParcelEventsQuery = z.infer<typeof listParcelEventsQuerySchema>;
export type TransitionParcelStatusInput = z.infer<typeof transitionParcelStatusSchema>;
export type CancelParcelInput = z.infer<typeof cancelParcelSchema>;
export type CollectCodInput = z.infer<typeof collectCodSchema>;
