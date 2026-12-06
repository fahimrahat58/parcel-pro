import { Schema, model, models } from "mongoose";
import { SESSION_REVOKE_REASONS } from "./session.constant";
import { SESSION_FAMILY_STATUSES } from "./session-family.constant";
import type { ISessionFamily, SessionFamilyModel } from "./session-family.interface";

const sessionFamilySchema = new Schema<ISessionFamily, SessionFamilyModel>(
  {
    familyId: {
      type: String,
      required: true,
      trim: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: SESSION_FAMILY_STATUSES,
      required: true,
      default: "active",
    },
    currentSessionId: {
      type: Schema.Types.ObjectId,
      ref: "AuthSession",
    },
    revokedAt: { type: Date },
    revokedReason: {
      type: String,
      enum: SESSION_REVOKE_REASONS,
    },
    lastUsedAt: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

sessionFamilySchema.index({ familyId: 1 }, { unique: true, name: "uniq_session_families_family_id" });
sessionFamilySchema.index({ userId: 1, status: 1, createdAt: -1 }, { name: "idx_session_families_user_status_created" });
sessionFamilySchema.index({ status: 1, revokedAt: 1 }, { name: "idx_session_families_status_revoked_at" });

export const SessionFamily =
  (models.SessionFamily as SessionFamilyModel) ||
  model<ISessionFamily, SessionFamilyModel>("SessionFamily", sessionFamilySchema);
