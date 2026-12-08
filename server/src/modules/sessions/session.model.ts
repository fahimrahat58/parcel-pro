import { Schema, model, models } from "mongoose";
import { SESSION_REVOKE_REASONS } from "./session.constant";
import type { AuthSessionModel, IAuthSession } from "./session.interface";

const authSessionSchema = new Schema<IAuthSession, AuthSessionModel>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ["customer", "operator", "admin"],
      required: true,
      index: true,
    },
    refreshTokenHash: {
      type: String,
      required: true,
      select: false, // never return token hash by default
      trim: true,
    },
    csrfTokenHash: {
      type: String,
      select: false,
      trim: true,
    },
    tokenFamilyId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    replacedBySessionId: {
      type: Schema.Types.ObjectId,
      ref: "AuthSession",
    },
    rotatedAt: { type: Date },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: { type: Date },
    revokedReason: {
      type: String,
      enum: SESSION_REVOKE_REASONS,
    },
    lastUsedAt: { type: Date },
    ip: {
      type: String,
      trim: true,
      maxlength: 128,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 512,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Indexes
authSessionSchema.index({ refreshTokenHash: 1 }, { unique: true, name: "uniq_auth_sessions_refresh_hash" });
authSessionSchema.index(
  { userId: 1, revokedAt: 1, expiresAt: 1 },
  { name: "idx_auth_sessions_user_revoked_expires" },
);
authSessionSchema.index({ userId: 1, createdAt: -1 }, { name: "idx_auth_sessions_user_created_desc" });
authSessionSchema.index({ tokenFamilyId: 1, createdAt: -1 }, { name: "idx_auth_sessions_family_created_desc" });
authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "ttl_auth_sessions_expires_at" });

export const AuthSession =
  (models.AuthSession as AuthSessionModel) ||
  model<IAuthSession, AuthSessionModel>("AuthSession", authSessionSchema);
