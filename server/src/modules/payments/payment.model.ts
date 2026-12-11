import { model, models, Schema } from "mongoose";
import {
  PAYMENT_CURRENCY,
  PAYMENT_PROVIDERS,
  PAYMENT_PURPOSES,
  PAYMENT_STATUSES,
} from "./payment.constant";
import type { IPayment, PaymentModel } from "./payment.interface";

const paymentSchema = new Schema<IPayment, PaymentModel>(
  {
    parcelId: { type: Schema.Types.ObjectId, ref: "Parcel", required: true, immutable: true },
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    provider: { type: String, enum: [...PAYMENT_PROVIDERS], required: true, default: "sslcommerz", immutable: true },
    purpose: { type: String, enum: [...PAYMENT_PURPOSES], required: true, default: "parcel_prepaid", immutable: true },
    status: { type: String, enum: [...PAYMENT_STATUSES], required: true, default: "initiated" },
    amount: {
      type: Number,
      required: true,
      min: 0,
      immutable: true,
      validate: { validator: Number.isInteger, message: "amount must be an integer BDT amount" },
    },
    currency: { type: String, enum: [PAYMENT_CURRENCY], required: true, default: PAYMENT_CURRENCY, immutable: true },
    tranId: { type: String, required: true, trim: true, minlength: 8, maxlength: 64, immutable: true },
    sessionKey: { type: String, trim: true, maxlength: 256 },
    gatewayUrl: { type: String, trim: true, maxlength: 2048 },
    gatewayTransactionId: { type: String, trim: true, maxlength: 128 },
    gatewayStatus: { type: String, trim: true, maxlength: 64 },
    validationStatus: { type: String, trim: true, maxlength: 64 },
    idempotencyKey: { type: String, trim: true, maxlength: 128, immutable: true },
    initiatedAt: { type: Date, required: true, default: () => new Date(), immutable: true },
    paidAt: { type: Date },
    failedAt: { type: Date },
    cancelledAt: { type: Date },
    ipnReceivedAt: { type: Date },
    lastIpnPayloadHash: { type: String, trim: true, maxlength: 128 },
    validationResponse: { type: Schema.Types.Mixed },
    failureReason: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true, versionKey: false },
);

paymentSchema.index({ tranId: 1 }, { unique: true, name: "uniq_payments_tran_id" });
paymentSchema.index({ parcelId: 1, createdAt: -1 }, { name: "idx_payments_parcel_created" });
paymentSchema.index({ customerId: 1, createdAt: -1 }, { name: "idx_payments_customer_created" });
paymentSchema.index({ status: 1, createdAt: -1 }, { name: "idx_payments_status_created" });
paymentSchema.index({ gatewayTransactionId: 1 }, { sparse: true, name: "idx_payments_gateway_txn" });
paymentSchema.index(
  { customerId: 1, parcelId: 1, idempotencyKey: 1 },
  { unique: true, sparse: true, name: "uniq_payments_customer_parcel_idempotency" },
);

export const Payment =
  (models.Payment as PaymentModel) || model<IPayment, PaymentModel>("Payment", paymentSchema);
