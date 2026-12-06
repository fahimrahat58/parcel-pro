import type { HydratedDocument, Model, Types } from "mongoose";
import type { AuditEntityType } from "./audit-log.constant";

export interface IAuditLog {
  action: string;
  actorUserId?: Types.ObjectId;
  actorRole?: string;
  entityType: AuditEntityType;
  entityId: string;
  branchId?: Types.ObjectId;
  summary: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

export type AuditLogDocument = HydratedDocument<IAuditLog>;
export type AuditLogModel = Model<IAuditLog>;
