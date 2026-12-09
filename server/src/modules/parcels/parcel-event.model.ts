import { model, models, Schema } from "mongoose";
import {
  PARCEL_EVENT_SOURCES,
  PARCEL_EVENT_TYPES,
  PARCEL_STATUSES,
} from "./parcel.constant";
import type { IParcelEvent, ParcelEventModel } from "./parcel.interface";

/**
 * Append-only parcel history. This model intentionally exposes no update or
 * delete service methods; fields are also marked immutable at the schema level.
 */
const parcelEventSchema = new Schema<IParcelEvent, ParcelEventModel>(
  {
    parcelId: {
      type: Schema.Types.ObjectId,
      ref: "Parcel",
      required: true,
      immutable: true,
    },
    trackingId: { type: String, required: true, trim: true, uppercase: true, immutable: true },
    type: {
      type: String,
      enum: [...PARCEL_EVENT_TYPES],
      required: true,
      immutable: true,
    },
    fromStatus: { type: String, enum: [...PARCEL_STATUSES], immutable: true },
    toStatus: { type: String, enum: [...PARCEL_STATUSES], immutable: true },
    note: { type: String, trim: true, maxlength: 1000, immutable: true },
    metadata: { type: Schema.Types.Mixed, immutable: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: "User", immutable: true },
    actorRole: { type: String, trim: true, maxlength: 32, immutable: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", immutable: true },
    source: {
      type: String,
      enum: [...PARCEL_EVENT_SOURCES],
      required: true,
      immutable: true,
    },
    occurredAt: { type: Date, required: true, default: Date.now, immutable: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

parcelEventSchema.index({ parcelId: 1, occurredAt: 1 }, { name: "idx_parcel_events_parcel_occurred" });
parcelEventSchema.index(
  { trackingId: 1, occurredAt: 1 },
  { name: "idx_parcel_events_tracking_occurred" },
);
parcelEventSchema.index(
  { actorUserId: 1, occurredAt: -1 },
  { name: "idx_parcel_events_actor_occurred" },
);

export const ParcelEvent =
  (models.ParcelEvent as ParcelEventModel) ||
  model<IParcelEvent, ParcelEventModel>("ParcelEvent", parcelEventSchema);
