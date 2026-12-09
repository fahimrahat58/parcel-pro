import { model, models, Schema } from "mongoose";
import { COD_RECORD_STATUSES } from "./parcel.constant";
import type { ICodRecord, CodRecordModel } from "./parcel.interface";

const codRecordSchema = new Schema<ICodRecord, CodRecordModel>(
  {
    parcelId: {
      type: Schema.Types.ObjectId,
      ref: "Parcel",
      required: true,
      unique: true,
      immutable: true,
    },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    amountDue: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "amountDue must be an integer amount in BDT",
      },
    },
    amountCollected: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: "amountCollected must be an integer amount in BDT",
      },
    },
    status: {
      type: String,
      enum: [...COD_RECORD_STATUSES],
      required: true,
      default: "pending",
    },
    collectedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
    collectedAt: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

codRecordSchema.index({ parcelId: 1 }, { unique: true, name: "uniq_cod_records_parcel" });
codRecordSchema.index(
  { branchId: 1, status: 1, createdAt: -1 },
  { name: "idx_cod_records_branch_status_created" },
);
codRecordSchema.index(
  { collectedByUserId: 1, collectedAt: -1 },
  { name: "idx_cod_records_collector_collected" },
);

export const CodRecord =
  (models.CodRecord as CodRecordModel) ||
  model<ICodRecord, CodRecordModel>("CodRecord", codRecordSchema);
