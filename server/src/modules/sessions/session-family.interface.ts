import type { HydratedDocument, Model, Types } from "mongoose";
import type { SessionRevokeReason } from "./session.constant";
import type { SessionFamilyStatus } from "./session-family.constant";

export interface ISessionFamily {
  familyId: string;
  userId: Types.ObjectId;
  status: SessionFamilyStatus;
  currentSessionId?: Types.ObjectId;
  revokedAt?: Date;
  revokedReason?: SessionRevokeReason;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type SessionFamilyDocument = HydratedDocument<ISessionFamily>;
export type SessionFamilyModel = Model<ISessionFamily>;
