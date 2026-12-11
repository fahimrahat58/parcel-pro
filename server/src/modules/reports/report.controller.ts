import type { Request, Response } from "express";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { sendSuccess } from "../../utils/send-response";
import { reportService } from "./report.service";
import type { ReportActorContext } from "./report.types";
import type { CodReportQuery, ParcelReportQuery, PaymentReportQuery, SummaryReportQuery } from "./report.validation";

const actor = (req: Request): ReportActorContext => {
  const auth = req.auth;
  if (!auth) throw new AppError("Authentication required", HTTP_STATUS.UNAUTHORIZED, { code: "AUTH_REQUIRED" });
  return {
    userId: auth.userId,
    role: auth.role,
    ...(auth.user.branchId ? { branchId: String(auth.user.branchId) } : {}),
  };
};

export const getSummaryReport = async (req: Request, res: Response): Promise<void> => {
  const data = await reportService.summary(req.query as unknown as SummaryReportQuery, actor(req));
  sendSuccess(res, data, "Summary report retrieved", HTTP_STATUS.OK);
};

export const getParcelReport = async (req: Request, res: Response): Promise<void> => {
  const data = await reportService.parcels(req.query as unknown as ParcelReportQuery, actor(req));
  sendSuccess(res, data, "Parcel report retrieved", HTTP_STATUS.OK);
};

export const getCodReport = async (req: Request, res: Response): Promise<void> => {
  const data = await reportService.cod(req.query as unknown as CodReportQuery, actor(req));
  sendSuccess(res, data, "COD report retrieved", HTTP_STATUS.OK);
};

export const getPaymentReport = async (req: Request, res: Response): Promise<void> => {
  const data = await reportService.payments(req.query as unknown as PaymentReportQuery, actor(req));
  sendSuccess(res, data, "Payment report retrieved", HTTP_STATUS.OK);
};
