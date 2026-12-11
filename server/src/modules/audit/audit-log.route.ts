import { Router } from "express";
import { requireAdmin, requireAuth } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../utils/asyncHandler";
import { getAuditLogById, listAuditLogs } from "./audit-log.controller";
import { auditLogIdParamsSchema, listAuditLogsQuerySchema } from "./audit-log.validation";

export const auditLogRouter = Router();

auditLogRouter.use(requireAuth, requireAdmin);

auditLogRouter.get("/", validateRequest({ query: listAuditLogsQuerySchema }), asyncHandler(listAuditLogs));
auditLogRouter.get("/:id", validateRequest({ params: auditLogIdParamsSchema }), asyncHandler(getAuditLogById));
