import { model, models, Schema } from "mongoose";
import {
  PARCEL_COD_STATUSES,
  PARCEL_PAYMENT_STATUSES,
  PARCEL_PAYMENT_TYPES,
  PARCEL_STATUSES,
  PARCEL_TYPES,
} from "./parcel.constant";
import type { IParcel, IParcelContact, ParcelModel } from "./parcel.interface";

const contactSchema = new Schema<IParcelContact>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    phone: { type: String, required: true, trim: true, minlength: 5, maxlength: 30 },
    address: { type: String, required: true, trim: true, minlength: 5, maxlength: 500 },
  },
  { _id: false },
);

const parcelSchema = new Schema<IParcel, ParcelModel>(
  {
    trackingId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 12,
      maxlength: 12,
      immutable: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    createdByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    originBranchId: {
      type: Schema.Types.ObjectId,
      ref: "Branch",
      required: true,
      immutable: true,
    },
    destinationBranchId: {
      type: Schema.Types.ObjectId,
      ref: "Branch",
      required: true,
      immutable: true,
    },
    currentBranchId: {
      type: Schema.Types.ObjectId,
      ref: "Branch",
      required: true,
    },
    sender: { type: contactSchema, required: true, immutable: true },
    receiver: { type: contactSchema, required: true, immutable: true },
    parcelType: {
      type: String,
      enum: [...PARCEL_TYPES],
      required: true,
      default: "parcel",
      immutable: true,
    },
    weightKg: {
      type: Number,
      required: true,
      min: Number.EPSILON,
      max: 50,
      immutable: true,
    },
    deliveryCharge: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "deliveryCharge must be an integer amount in BDT",
      },
      immutable: true,
    },
    codAmount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: "codAmount must be an integer amount in BDT",
      },
      immutable: true,
    },
    totalCollectableAmount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "totalCollectableAmount must be an integer amount in BDT",
      },
      immutable: true,
    },
    paymentType: {
      type: String,
      enum: [...PARCEL_PAYMENT_TYPES],
      required: true,
      immutable: true,
    },
    paymentStatus: {
      type: String,
      enum: [...PARCEL_PAYMENT_STATUSES],
      required: true,
      default: "unpaid",
    },
    codStatus: {
      type: String,
      enum: [...PARCEL_COD_STATUSES],
      required: true,
      default: "not_applicable",
    },
    status: {
      type: String,
      enum: [...PARCEL_STATUSES],
      required: true,
      default: "booked",
    },
    deliveryAttemptCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "deliveryAttemptCount must be an integer",
      },
    },
    lastDeliveryAttemptAt: { type: Date },
    deliveredAt: { type: Date },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 128,
      select: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

parcelSchema.index({ trackingId: 1 }, { unique: true, name: "uniq_parcels_tracking_id" });
parcelSchema.index(
  { customerId: 1, idempotencyKey: 1 },
  { unique: true, sparse: true, name: "uniq_parcels_customer_idempotency" },
);
parcelSchema.index({ customerId: 1, createdAt: -1 }, { name: "idx_parcels_customer_created" });
parcelSchema.index(
  { originBranchId: 1, status: 1, createdAt: -1 },
  { name: "idx_parcels_origin_status_created" },
);
parcelSchema.index(
  { currentBranchId: 1, status: 1, createdAt: -1 },
  { name: "idx_parcels_current_status_created" },
);
parcelSchema.index(
  { destinationBranchId: 1, status: 1, createdAt: -1 },
  { name: "idx_parcels_destination_status_created" },
);
parcelSchema.index({ status: 1, createdAt: -1 }, { name: "idx_parcels_status_created" });
parcelSchema.index({ paymentStatus: 1, createdAt: -1 }, { name: "idx_parcels_payment_status_created" });
parcelSchema.index({ codStatus: 1, currentBranchId: 1 }, { name: "idx_parcels_cod_status_branch" });
parcelSchema.index({ createdAt: -1 }, { name: "idx_parcels_created_desc" });

export const Parcel = (models.Parcel as ParcelModel) || model<IParcel, ParcelModel>("Parcel", parcelSchema);
