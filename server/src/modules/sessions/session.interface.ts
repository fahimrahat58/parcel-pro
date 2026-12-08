import type { HydratedDocument, Model, Types } from "mongoose";
import type { UserRole } from "../../constants/auth";
import type { SessionRevokeReason } from "./session.constant";

export interface IAuthSession {
  userId: Types.ObjectId;
  role: UserRole;
  refreshTokenHash: string;
  csrfTokenHash?: string;
  tokenFamilyId: string; // groups refresh rotations; used for reuse detection
  replacedBySessionId?: Types.ObjectId;
  rotatedAt?: Date;
  expiresAt: Date;
  revokedAt?: Date;
  revokedReason?: SessionRevokeReason;
  lastUsedAt?: Date;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type AuthSessionDocument = HydratedDocument<IAuthSession>;
export type AuthSessionModel = Model<IAuthSession>;
