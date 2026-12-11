import type { IAuditLog } from "./audit-log.interface";
import type { Types } from "mongoose";

export type AuditLogRecord = IAuditLog & { _id: Types.ObjectId };

export const toAuditLogDto = (log: AuditLogRecord) => ({
  id: String(log._id),
  action: log.action,
  actorUserId: log.actorUserId ? String(log.actorUserId) : undefined,
  actorRole: log.actorRole,
  entityType: log.entityType,
  entityId: String(log.entityId),
  branchId: log.branchId ? String(log.branchId) : undefined,
  summary: log.summary,
  metadata: log.metadata ?? undefined,
  createdAt: log.createdAt,
});
