import { env } from "../../config/env";
import { HTTP_STATUS } from "../../constants/http-status";
import { AppError } from "../../errors/AppError";
import { auditLogService } from "../audit/audit-log.service";
import { runInTransaction } from "../../utils/mongo-transaction";
import { assertValidObjectId } from "../../utils/object-id";
import { Parcel } from "../parcels/parcel.model";
import { ParcelEvent } from "../parcels/parcel-event.model";
import { PAYMENT_AUDIT_ACTIONS, SSLCOMMERZ_SUCCESS_STATUSES } from "./payment.constant";
import type { PaymentRecord, SslCommerzValidationResponse } from "./payment.interface";
import { Payment } from "./payment.model";
import type { InitiatePaymentInput, ListPaymentsQuery, SslCommerzCallbackPayload } from "./payment.validation";
import { generatePaymentTranId, hashPayload, isSameAmount } from "./payment.util";
import { initiateSslCommerzSession, validateSslCommerzTransaction } from "./sslcommerz.client";

export interface PaymentActorContext {
  userId: string;
  role: "customer" | "operator" | "admin";
  ip?: string;
  userAgent?: string;
}

export interface PaymentListResult {
  items: PaymentRecord[];
  meta: { page: number; limit: number; total: number; totalPages: number; sortBy: string; sortOrder: "asc" | "desc" };
}

const notFound = () => new AppError("Payment not found", HTTP_STATUS.NOT_FOUND, { code: "PAYMENT_NOT_FOUND" });

const toObjectId = (id: string, label: string) => assertValidObjectId(id, label);

const buildFrontendRedirect = (tranId: string, result: "success" | "fail" | "cancel") => {
  const primaryOrigin = env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)[0] ?? '';
  const base = env.FRONTEND_PAYMENT_RESULT_URL_BASE ?? `${primaryOrigin.replace(/\/$/, "")}/dashboard/payments/result`;
  const url = new URL(base);
  url.searchParams.set("tranId", tranId);
  url.searchParams.set("result", result);
  return url.toString();
};

const sanitizeValidation = (v: SslCommerzValidationResponse): Record<string, unknown> => {
  const allowed = ["status", "tran_id", "val_id", "amount", "currency", "store_amount", "card_type", "card_brand", "card_issuer", "bank_tran_id", "tran_date", "risk_level", "risk_title", "validated_on"] as const;
  const out: Record<string, unknown> = {};
  for (const k of allowed) {
    const value = v[k];
    if (value === undefined || value === null || value === "") continue;
    out[k] = String(value).slice(0, 128);
  }
  return out;
};

export class PaymentService {
  async initiateForParcel(input: InitiatePaymentInput, actor: PaymentActorContext) {
    if (actor.role !== "customer") {
      throw new AppError("Only customers can initiate prepaid parcel payments", HTTP_STATUS.FORBIDDEN, { code: "CUSTOMER_ACCOUNT_REQUIRED" });
    }

    const parcelId = toObjectId(input.parcelId, "parcelId");
    const customerId = toObjectId(actor.userId, "customerId");
    const parcel = await Parcel.findById(parcelId).lean().exec();
    if (!parcel) throw new AppError("Parcel not found", HTTP_STATUS.NOT_FOUND, { code: "PARCEL_NOT_FOUND" });
    if (String(parcel.customerId) !== actor.userId) {
      throw new AppError("Parcel not found", HTTP_STATUS.NOT_FOUND, { code: "PARCEL_NOT_FOUND" });
    }
    if (parcel.paymentType !== "prepaid") {
      throw new AppError("Only prepaid parcels can be paid online", HTTP_STATUS.CONFLICT, { code: "PAYMENT_NOT_ELIGIBLE" });
    }
    if (parcel.status === "cancelled") {
      throw new AppError("Cancelled parcels cannot be paid", HTTP_STATUS.CONFLICT, { code: "PAYMENT_NOT_ELIGIBLE" });
    }
    if (parcel.paymentStatus === "paid") {
      const existingPaid = await Payment.findOne({ parcelId: parcel._id, status: "paid" }).sort({ paidAt: -1, createdAt: -1 }).lean().exec();
      if (existingPaid) return { payment: existingPaid as unknown as PaymentRecord, created: false };
      throw new AppError("Parcel is already marked as paid", HTTP_STATUS.CONFLICT, { code: "PARCEL_ALREADY_PAID" });
    }

    if (input.idempotencyKey) {
      const existing = await Payment.findOne({ parcelId: parcel._id, customerId, idempotencyKey: input.idempotencyKey }).lean().exec();
      if (existing && (existing.status === "pending" || existing.status === "paid" || existing.status === "initiated")) {
        return { payment: existing as unknown as PaymentRecord, created: false };
      }
    }

    // Reuse latest open pending attempt for same parcel/customer when it already has a gateway URL.
    const reusable = await Payment.findOne({ parcelId: parcel._id, customerId, status: "pending", gatewayUrl: { $exists: true, $ne: "" } })
      .sort({ createdAt: -1 }).lean().exec();
    if (reusable && !input.idempotencyKey) {
      return { payment: reusable as unknown as PaymentRecord, created: false };
    }

    const amount = parcel.deliveryCharge;
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new AppError("Parcel payment amount is invalid", HTTP_STATUS.CONFLICT, { code: "INVALID_PAYMENT_AMOUNT" });
    }

    const tranId = generatePaymentTranId();
    const now = new Date();
    let payment;
    try {
      const [created] = await Payment.create([{
        parcelId: parcel._id,
        customerId,
        provider: "sslcommerz",
        purpose: "parcel_prepaid",
        status: "initiated",
        amount,
        currency: "BDT",
        tranId,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        initiatedAt: now,
      }]);
      payment = created;
    } catch (err) {
      // Concurrent duplicate initiation with same idempotency key: return existing.
      if (input.idempotencyKey && err && typeof err === "object" && "code" in err && (err as { code?: number }).code === 11000) {
        const existing = await Payment.findOne({ parcelId: parcel._id, customerId, idempotencyKey: input.idempotencyKey }).lean().exec();
        if (existing) return { payment: existing as unknown as PaymentRecord, created: false };
      }
      throw err;
    }
    if (!payment) throw new Error("Failed to create payment");

    try {
      await auditLogService.create({
        action: PAYMENT_AUDIT_ACTIONS.initiated,
        actorUserId: actor.userId,
        actorRole: actor.role,
        entityType: "payment",
        entityId: payment._id,
        summary: "Payment initiation requested",
        metadata: { parcelId: String(parcel._id), tranId, amount, currency: "BDT", provider: "sslcommerz" },
        ...(actor.ip ? { ip: actor.ip } : {}),
        ...(actor.userAgent ? { userAgent: actor.userAgent } : {}),
      });
    } catch {
      // audit failure should not leak gateway side effects; keep payment initiated and continue.
    }

    let gateway;
    try {
      gateway = await initiateSslCommerzSession({
        tran_id: payment.tranId,
        total_amount: amount,
        currency: "BDT",
        success_url: env.SSLCOMMERZ_SUCCESS_URL as string,
        fail_url: env.SSLCOMMERZ_FAIL_URL as string,
        cancel_url: env.SSLCOMMERZ_CANCEL_URL as string,
        ipn_url: env.SSLCOMMERZ_IPN_URL as string,
        product_name: `Parcel ${parcel.trackingId}`,
        product_category: "Courier",
        product_profile: "general",
        cus_name: parcel.sender?.name || "ParcelPro Customer",
        cus_email: "customer@example.com",
        cus_add1: parcel.sender?.address || "Bangladesh",
        cus_city: "Dhaka",
        cus_postcode: "1000",
        cus_country: "Bangladesh",
        cus_phone: parcel.sender?.phone || "01700000000",
        shipping_method: "NO",
        num_of_item: 1,
        value_a: String(parcel._id),
        value_b: String(customerId),
      });
    } catch (error) {
      await Payment.updateOne({ _id: payment._id, status: "initiated" }, { $set: { status: "failed", failedAt: new Date(), failureReason: "Gateway initialization failed" } }).exec();
      throw error;
    }

    const gatewayUrl = typeof gateway.GatewayPageURL === "string" ? gateway.GatewayPageURL : typeof gateway.redirectGatewayURL === "string" ? gateway.redirectGatewayURL : undefined;
    const sessionKey = typeof gateway.sessionkey === "string" ? gateway.sessionkey : undefined;
    if (!gatewayUrl) {
      await Payment.updateOne({ _id: payment._id, status: "initiated" }, { $set: { status: "failed", failedAt: new Date(), failureReason: "Gateway did not return redirect URL" } }).exec();
      throw new AppError("Payment gateway did not return a checkout URL", HTTP_STATUS.BAD_GATEWAY, { code: "PAYMENT_GATEWAY_INVALID_RESPONSE" });
    }

    payment.status = "pending";
    payment.gatewayUrl = gatewayUrl;
    if (sessionKey) payment.sessionKey = sessionKey;
    await payment.save();

    return { payment: payment.toObject() as unknown as PaymentRecord, created: true };
  }

  async getById(id: string, actor: PaymentActorContext) {
    const payment = await Payment.findById(toObjectId(id, "paymentId")).lean().exec();
    if (!payment) throw notFound();
    if (actor.role === "customer" && String(payment.customerId) !== actor.userId) throw notFound();
    return payment as unknown as PaymentRecord;
  }

  async getByTranId(tranId: string, actor: PaymentActorContext) {
    const payment = await Payment.findOne({ tranId: tranId.trim() }).lean().exec();
    if (!payment) throw notFound();
    if (actor.role === "customer" && String(payment.customerId) !== actor.userId) throw notFound();
    return payment as unknown as PaymentRecord;
  }

  async list(query: ListPaymentsQuery, actor: PaymentActorContext): Promise<PaymentListResult> {
    if (actor.role !== "customer" && actor.role !== "admin") {
      throw new AppError("Insufficient permissions", HTTP_STATUS.FORBIDDEN, { code: "FORBIDDEN" });
    }
    const filter: Record<string, unknown> = {};
    if (actor.role === "customer") filter.customerId = toObjectId(actor.userId, "customerId");
    if (query.status) filter.status = query.status;
    if (query.parcelId) filter.parcelId = toObjectId(query.parcelId, "parcelId");
    const skip = (query.page - 1) * query.limit;
    const sort = { [query.sortBy]: query.sortOrder === "asc" ? 1 : -1 } as Record<string, 1 | -1>;
    const [items, total] = await Promise.all([
      Payment.find(filter).sort(sort).skip(skip).limit(query.limit).lean().exec(),
      Payment.countDocuments(filter).exec(),
    ]);
    return { items: items as unknown as PaymentRecord[], meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) || 1, sortBy: query.sortBy, sortOrder: query.sortOrder } };
  }

  private async recordInvalidNotification(payment: PaymentRecord | null, payload: SslCommerzCallbackPayload, reason: string) {
    try {
      await auditLogService.create({
        action: PAYMENT_AUDIT_ACTIONS.invalidNotification,
        actorRole: "system",
        entityType: "payment",
        entityId: payment?._id ? String(payment._id) : (payload.tran_id || "unknown"),
        summary: "Invalid or unverified payment notification",
        metadata: { reason, tranId: payload.tran_id, valId: payload.val_id, status: payload.status, amount: payload.amount, currency: payload.currency },
      });
    } catch {
      // best-effort audit; do not mutate payment state
    }
  }

  async handleGatewayNotification(payload: SslCommerzCallbackPayload, source: "ipn" | "success" | "fail" | "cancel") {
    const tranId = typeof payload.tran_id === "string" ? payload.tran_id.trim() : "";
    if (!tranId) {
      await this.recordInvalidNotification(null, payload, "missing_tran_id");
      return { kind: "ignored" as const, reason: "missing_tran_id" as const };
    }

    const payment = await Payment.findOne({ tranId }).lean().exec() as unknown as PaymentRecord | null;
    if (!payment) {
      await this.recordInvalidNotification(null, payload, "unknown_tran_id");
      return { kind: "ignored" as const, reason: "unknown_tran_id" as const };
    }

    const payloadHash = hashPayload(payload as Record<string, unknown>);
    if (payment.status === "paid") {
      return { kind: "noop" as const, payment, result: "success" as const };
    }
    if ((payment.status === "failed" || payment.status === "cancelled" || payment.status === "expired") && payment.lastIpnPayloadHash === payloadHash) {
      return { kind: "noop" as const, payment, result: (payment.status === "cancelled" ? "cancel" : "fail") as "cancel" | "fail" };
    }

    const valId = typeof payload.val_id === "string" ? payload.val_id.trim() : "";
    const gatewayStatus = typeof payload.status === "string" ? payload.status.trim().toUpperCase() : "";

    // No val_id: cannot validate; only record non-success terminal hints as failed/cancelled when clearly indicated.
    if (!valId) {
      if (source === "cancel" || gatewayStatus === "CANCELLED") {
        const updated = await this.markTerminalIfPending(payment._id.toString(), "cancelled", { gatewayStatus, payloadHash, failureReason: "Cancelled by customer/gateway" });
        return { kind: "updated" as const, payment: (updated ?? payment) as PaymentRecord, result: "cancel" as const };
      }
      if (source === "fail" || gatewayStatus === "FAILED") {
        const updated = await this.markTerminalIfPending(payment._id.toString(), "failed", { gatewayStatus, payloadHash, failureReason: "Payment failed" });
        return { kind: "updated" as const, payment: (updated ?? payment) as PaymentRecord, result: "fail" as const };
      }
      await this.recordInvalidNotification(payment, payload, "missing_val_id_for_nonterminal");
      return { kind: "ignored" as const, reason: "missing_val_id" as const };
    }

    let validation: SslCommerzValidationResponse;
    try {
      validation = await validateSslCommerzTransaction({ valId });
    } catch (error) {
      // Keep pending/validating; do not mutate to paid/failed on gateway validation outage.
      await Payment.updateOne({ _id: payment._id, status: { $in: ["initiated", "pending"] } }, { $set: { status: "validating", ipnReceivedAt: new Date(), lastIpnPayloadHash: payloadHash, ...(gatewayStatus ? { gatewayStatus } : {}), ...(valId ? { gatewayTransactionId: valId } : {}) } }).exec();
      throw error;
    }

    const validatedTranId = String(validation.tran_id ?? "").trim();
    const validatedStatus = String(validation.status ?? "").trim().toUpperCase();
    const validatedValId = String(validation.val_id ?? valId).trim();
    const currency = String(validation.currency ?? payload.currency ?? "BDT").trim().toUpperCase();
    const amountMatches = isSameAmount(payment.amount, validation.amount ?? payload.amount);
    const tranMatches = validatedTranId === payment.tranId;
    const valMatches = validatedValId === valId;
    const currencyMatches = currency === payment.currency;
    const success = SSLCOMMERZ_SUCCESS_STATUSES.has(validatedStatus);

    if (!tranMatches || !valMatches || !amountMatches || !currencyMatches) {
      await this.recordInvalidNotification(payment, payload, "validation_mismatch");
      // Do not mutate state on invalid/mismatched notifications.
      return { kind: "ignored" as const, reason: "validation_mismatch" as const };
    }

    if (success) {
      const settled = await this.settlePaid(payment.tranId, validation, payloadHash);
      return { kind: "updated" as const, payment: settled, result: "success" as const };
    }

    if (validatedStatus === "CANCELLED" || source === "cancel") {
      const updated = await this.markTerminalIfPending(payment._id.toString(), "cancelled", { gatewayStatus: validatedStatus || gatewayStatus, payloadHash, failureReason: "Cancelled", validationResponse: sanitizeValidation(validation), gatewayTransactionId: validatedValId });
      return { kind: "updated" as const, payment: (updated ?? payment) as PaymentRecord, result: "cancel" as const };
    }

    const updated = await this.markTerminalIfPending(payment._id.toString(), "failed", { gatewayStatus: validatedStatus || gatewayStatus || "FAILED", payloadHash, failureReason: "Gateway reported unsuccessful payment", validationResponse: sanitizeValidation(validation), gatewayTransactionId: validatedValId });
    return { kind: "updated" as const, payment: (updated ?? payment) as PaymentRecord, result: "fail" as const };
  }

  private async markTerminalIfPending(paymentId: string, status: "failed" | "cancelled" | "expired", data: { gatewayStatus?: string; payloadHash?: string; failureReason?: string; validationResponse?: Record<string, unknown>; gatewayTransactionId?: string }) {
    return runInTransaction(async (session) => {
      const payment = await Payment.findById(paymentId).session(session).exec();
      if (!payment) return null;
      if (payment.status === "paid") return payment.toObject() as unknown as PaymentRecord;
      if (payment.status === status) return payment.toObject() as unknown as PaymentRecord;
      if (!["initiated", "pending", "validating"].includes(payment.status)) return payment.toObject() as unknown as PaymentRecord;

      const now = new Date();
      payment.status = status;
      if (data.gatewayStatus) payment.gatewayStatus = data.gatewayStatus;
      if (data.payloadHash) payment.lastIpnPayloadHash = data.payloadHash;
      if (data.failureReason) payment.failureReason = data.failureReason;
      if (data.validationResponse) payment.validationResponse = data.validationResponse;
      if (data.gatewayTransactionId) payment.gatewayTransactionId = data.gatewayTransactionId;
      payment.ipnReceivedAt = payment.ipnReceivedAt ?? now;
      if (status === "failed") payment.failedAt = payment.failedAt ?? now;
      if (status === "cancelled") payment.cancelledAt = payment.cancelledAt ?? now;
      await payment.save({ session });

      if (payment.purpose === "parcel_prepaid") {
        const parcel = await Parcel.findById(payment.parcelId).session(session).exec();
        if (parcel && parcel.paymentType === "prepaid" && parcel.paymentStatus !== "paid") {
          parcel.paymentStatus = status === "cancelled" ? "unpaid" : "failed";
          await parcel.save({ session });
          await ParcelEvent.create([{ parcelId: parcel._id, trackingId: parcel.trackingId, type: "payment_updated", note: status === "cancelled" ? "Payment cancelled" : "Payment failed", metadata: { paymentId: String(payment._id), tranId: payment.tranId, status, amount: payment.amount, currency: payment.currency }, actorRole: "system", source: "system", occurredAt: now }], { session });
        }
      }

      await auditLogService.create({
        action: status === "cancelled" ? PAYMENT_AUDIT_ACTIONS.cancelled : PAYMENT_AUDIT_ACTIONS.failed,
        actorRole: "system",
        entityType: "payment",
        entityId: payment._id,
        summary: status === "cancelled" ? "Payment cancelled" : "Payment failed",
        metadata: { parcelId: String(payment.parcelId), tranId: payment.tranId, status, amount: payment.amount, currency: payment.currency, gatewayStatus: data.gatewayStatus },
        session,
      });

      return payment.toObject() as unknown as PaymentRecord;
    });
  }

  private async settlePaid(tranId: string, validation: SslCommerzValidationResponse, payloadHash: string): Promise<PaymentRecord> {
    return runInTransaction(async (session) => {
      const payment = await Payment.findOne({ tranId }).session(session).exec();
      if (!payment) throw notFound();
      if (payment.status === "paid") return payment.toObject() as unknown as PaymentRecord;
      if (!["initiated", "pending", "validating"].includes(payment.status)) {
        return payment.toObject() as unknown as PaymentRecord;
      }

      const parcel = await Parcel.findById(payment.parcelId).session(session).exec();
      if (!parcel) throw new AppError("Parcel not found for payment", HTTP_STATUS.NOT_FOUND, { code: "PARCEL_NOT_FOUND" });
      if (String(parcel.customerId) !== String(payment.customerId)) {
        throw new AppError("Payment parcel ownership mismatch", HTTP_STATUS.CONFLICT, { code: "PAYMENT_PARCEL_MISMATCH" });
      }
      if (parcel.paymentType !== "prepaid") {
        throw new AppError("Parcel is not eligible for prepaid settlement", HTTP_STATUS.CONFLICT, { code: "PAYMENT_NOT_ELIGIBLE" });
      }
      if (parcel.status === "cancelled") {
        throw new AppError("Cancelled parcel cannot be settled as paid", HTTP_STATUS.CONFLICT, { code: "PAYMENT_NOT_ELIGIBLE" });
      }
      if (parcel.deliveryCharge !== payment.amount) {
        throw new AppError("Payment amount does not match parcel amount", HTTP_STATUS.CONFLICT, { code: "PAYMENT_AMOUNT_MISMATCH" });
      }

      // Prevent duplicate paid attempts for same parcel.
      const existingPaid = await Payment.findOne({ parcelId: parcel._id, status: "paid", _id: { $ne: payment._id } }).session(session).lean().exec();
      if (existingPaid) {
        payment.status = "failed";
        payment.failedAt = new Date();
        payment.failureReason = "Another paid attempt already settled this parcel";
        payment.lastIpnPayloadHash = payloadHash;
        payment.validationResponse = sanitizeValidation(validation);
        await payment.save({ session });
        await auditLogService.create({ action: PAYMENT_AUDIT_ACTIONS.invalidNotification, actorRole: "system", entityType: "payment", entityId: payment._id, summary: "Duplicate paid attempt blocked", metadata: { tranId: payment.tranId, parcelId: String(parcel._id) }, session });
        return payment.toObject() as unknown as PaymentRecord;
      }

      const now = new Date();
      payment.status = "paid";
      payment.paidAt = now;
      payment.ipnReceivedAt = payment.ipnReceivedAt ?? now;
      const gTxn = String(validation.val_id ?? payment.gatewayTransactionId ?? "").trim(); if (gTxn) payment.gatewayTransactionId = gTxn;
      payment.gatewayStatus = String(validation.status ?? "VALID");
      payment.validationStatus = String(validation.status ?? "VALID");
      payment.validationResponse = sanitizeValidation(validation);
      payment.lastIpnPayloadHash = payloadHash;
      // clear failure reason on successful settlement
      payment.failureReason = undefined as unknown as string;
      await payment.save({ session });

      parcel.paymentStatus = "paid";
      await parcel.save({ session });

      await ParcelEvent.create([{ parcelId: parcel._id, trackingId: parcel.trackingId, type: "payment_updated", note: "Prepaid delivery charge paid", metadata: { paymentId: String(payment._id), tranId: payment.tranId, amount: payment.amount, currency: payment.currency, gatewayTransactionId: payment.gatewayTransactionId }, actorRole: "system", source: "system", occurredAt: now }], { session });

      await auditLogService.create({
        action: PAYMENT_AUDIT_ACTIONS.verified,
        actorRole: "system",
        entityType: "payment",
        entityId: payment._id,
        summary: "Payment verified and parcel marked paid",
        metadata: { parcelId: String(parcel._id), tranId: payment.tranId, amount: payment.amount, currency: payment.currency, gatewayTransactionId: payment.gatewayTransactionId, status: "paid" },
        session,
      });

      return payment.toObject() as unknown as PaymentRecord;
    });
  }

  getFrontendRedirectForTranId(tranId: string, result: "success" | "fail" | "cancel") {
    return buildFrontendRedirect(tranId, result);
  }
}

export const paymentService = new PaymentService();

