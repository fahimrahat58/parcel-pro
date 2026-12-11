import { z } from "zod";
import { PAYMENT_STATUSES } from "./payment.constant";

const objectId = z.string().trim().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");

export const initiatePaymentSchema = z.object({
  parcelId: objectId,
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
}).strict();

export type InitiatePaymentInput = z.infer<typeof initiatePaymentSchema>;

export const paymentIdParamsSchema = z.object({ id: objectId }).strict();
export const tranIdParamsSchema = z.object({ tranId: z.string().trim().min(8).max(64) }).strict();

export const listPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(["createdAt", "updatedAt", "paidAt", "status", "amount"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  status: z.enum(PAYMENT_STATUSES).optional(),
  parcelId: objectId.optional(),
}).strict();

export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;

// SSLCommerz may POST form-encoded fields; keep schema permissive but extract only needed strings.
const gatewayString = z.preprocess((v) => (v === undefined || v === null ? undefined : String(v)), z.string().trim().max(512).optional());

export const sslCommerzCallbackSchema = z.object({
  tran_id: gatewayString,
  val_id: gatewayString,
  amount: gatewayString,
  card_type: gatewayString,
  store_amount: gatewayString,
  card_no: gatewayString,
  bank_tran_id: gatewayString,
  status: gatewayString,
  tran_date: gatewayString,
  currency: gatewayString,
  card_issuer: gatewayString,
  card_brand: gatewayString,
  card_issuer_country: gatewayString,
  card_issuer_country_code: gatewayString,
  currency_type: gatewayString,
  currency_amount: gatewayString,
  value_a: gatewayString,
  value_b: gatewayString,
  value_c: gatewayString,
  value_d: gatewayString,
  verify_sign: gatewayString,
  verify_key: gatewayString,
  risk_level: gatewayString,
  risk_title: gatewayString,
}).passthrough();

export type SslCommerzCallbackPayload = z.infer<typeof sslCommerzCallbackSchema>;
