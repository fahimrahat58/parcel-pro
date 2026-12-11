import { z } from "zod";
import { PARCEL_STATUSES, PARCEL_PAYMENT_TYPES } from "../parcels/parcel.constant";
import { PAYMENT_STATUSES } from "../payments/payment.constant";

const isoDate = z.string().trim().refine((v) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return !Number.isNaN(new Date(v + "T00:00:00.000Z").getTime());
  const t = Date.parse(v);
  return !Number.isNaN(t);
}, "Must be YYYY-MM-DD or ISO datetime");
const objectId = z.string().trim().regex(/^[a-fA-F0-9]{24}$/ , "Must be a valid ObjectId");

const dateRange = {
  from: isoDate.optional(),
  to: isoDate.optional(),
};

export const summaryReportQuerySchema = z.object({
  ...dateRange,
  branchId: objectId.optional(),
}).strict();

export const parcelReportQuerySchema = z.object({
  ...dateRange,
  status: z.enum(PARCEL_STATUSES).optional(),
  paymentType: z.enum(PARCEL_PAYMENT_TYPES).optional(),
  branchId: objectId.optional(),
}).strict();

export const codReportQuerySchema = z.object({
  ...dateRange,
  branchId: objectId.optional(),
}).strict();

export const paymentReportQuerySchema = z.object({
  ...dateRange,
  status: z.enum(PAYMENT_STATUSES).optional(),
}).strict();

export type SummaryReportQuery = z.infer<typeof summaryReportQuerySchema>;
export type ParcelReportQuery = z.infer<typeof parcelReportQuerySchema>;
export type CodReportQuery = z.infer<typeof codReportQuerySchema>;
export type PaymentReportQuery = z.infer<typeof paymentReportQuerySchema>;
