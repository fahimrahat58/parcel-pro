import type { HydratedDocument, Model, Types } from "mongoose";
import type { PasswordResetPurpose } from "./password-reset.constant";

export interface IPasswordResetToken {
  userId: Types.ObjectId;
  tokenHash: string;
  purpose: PasswordResetPurpose;
  expiresAt: Date;
  usedAt?: Date;
  invalidatedAt?: Date;
  requestedBy?: Types.ObjectId; // admin actor for staff invite, if applicable
  requestedIp?: string;
  userAgent?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type PasswordResetTokenDocument = HydratedDocument<IPasswordResetToken>;
export type PasswordResetTokenModel = Model<IPasswordResetToken>;
