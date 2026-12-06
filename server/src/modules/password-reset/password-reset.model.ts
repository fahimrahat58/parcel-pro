import { Schema, model, models } from "mongoose";
import { PASSWORD_RESET_PURPOSES } from "./password-reset.constant";
import type { IPasswordResetToken, PasswordResetTokenModel } from "./password-reset.interface";

const passwordResetTokenSchema = new Schema<IPasswordResetToken, PasswordResetTokenModel>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      select: false, // never return token hash by default
      trim: true,
    },
    purpose: {
      type: String,
      enum: PASSWORD_RESET_PURPOSES,
      required: true,
      default: "password_reset",
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: { type: Date },
    invalidatedAt: { type: Date },
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    requestedIp: {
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
passwordResetTokenSchema.index(
  { tokenHash: 1 },
  { unique: true, name: "uniq_password_reset_tokens_token_hash" },
);
passwordResetTokenSchema.index(
  { userId: 1, purpose: 1, usedAt: 1, expiresAt: 1 },
  { name: "idx_password_reset_tokens_user_purpose_state" },
);
passwordResetTokenSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: "ttl_password_reset_tokens_expires_at" },
);

export const PasswordResetToken =
  (models.PasswordResetToken as PasswordResetTokenModel) ||
  model<IPasswordResetToken, PasswordResetTokenModel>("PasswordResetToken", passwordResetTokenSchema);
