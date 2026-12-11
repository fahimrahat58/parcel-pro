import { z } from "zod";
import { AUDIT_ENTITY_TYPES } from "./audit-log.constant";

const isoDate = z.string().trim().refine((v) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return !Number.isNaN(new Date(v + "T00:00:00.000Z").getTime());
  const t = Date.parse(v);
  return !Number.isNaN(t);
}, "Must be YYYY-MM-DD or ISO datetime");
const objectId = z.string().trim().regex(/^[a-fA-F0-9]{24}$/ , "Must be a valid ObjectId");

export const auditLogIdParamsSchema = z.object({ id: objectId }).strict();

export const listAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  action: z.string().trim().min(1).max(120).optional(),
  entityType: z.enum(AUDIT_ENTITY_TYPES).optional(),
  entityId: z.string().trim().min(1).max(128).optional(),
  actorUserId: objectId.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
}).strict();

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
