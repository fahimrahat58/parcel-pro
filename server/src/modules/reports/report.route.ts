import { Router } from "express";
import { requireAdmin, requireAuth, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../utils/asyncHandler";
import { getCodReport, getParcelReport, getPaymentReport, getSummaryReport } from "./report.controller";
import { codReportQuerySchema, parcelReportQuerySchema, paymentReportQuerySchema, summaryReportQuerySchema } from "./report.validation";

export const reportRouter = Router();

reportRouter.use(requireAuth);

// Summary/parcel/cod: admin or operator (branch-scoped in service). Customers denied.
reportRouter.get("/summary", requireRole("admin", "operator"), validateRequest({ query: summaryReportQuerySchema }), asyncHandler(getSummaryReport));
reportRouter.get("/parcels", requireRole("admin", "operator"), validateRequest({ query: parcelReportQuerySchema }), asyncHandler(getParcelReport));
reportRouter.get("/cod", requireRole("admin", "operator"), validateRequest({ query: codReportQuerySchema }), asyncHandler(getCodReport));

// Payments: admin only.
reportRouter.get("/payments", requireAdmin, validateRequest({ query: paymentReportQuerySchema }), asyncHandler(getPaymentReport));
