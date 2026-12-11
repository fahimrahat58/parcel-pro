import type { Request, Response } from "express";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { sendSuccess } from "../../utils/send-response";
import { auditLogService } from "./audit-log.service";
import { toAuditLogDto } from "./audit-log.serializer";
import type { ListAuditLogsQuery } from "./audit-log.validation";

export const listAuditLogs = async (req: Request, res: Response): Promise<void> => {
  const query = req.query as unknown as ListAuditLogsQuery;
  const result = await auditLogService.query({
    page: query.page,
    limit: query.limit,
    sortOrder: query.sortOrder,
    ...(query.action ? { action: query.action } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.entityId ? { entityId: query.entityId } : {}),
    ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
  });
  sendSuccess(res, { items: result.items.map((i) => toAuditLogDto(i as never)), meta: result.meta }, "Audit logs retrieved", HTTP_STATUS.OK);
};

export const getAuditLogById = async (req: Request, res: Response): Promise<void> => {
  const id = (req.params as { id: string }).id;
  const log = await auditLogService.findById(id);
  if (!log) {
    throw new AppError("Audit log not found", HTTP_STATUS.NOT_FOUND, { code: "AUDIT_LOG_NOT_FOUND" });
  }
  sendSuccess(res, { auditLog: toAuditLogDto(log as never) }, "Audit log retrieved", HTTP_STATUS.OK);
};
