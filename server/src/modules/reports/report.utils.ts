import { Types } from "mongoose";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import type { ReportActorContext } from "./report.types";

export const parseDateRange = (from?: string, to?: string) => {
  const range: { from?: Date; to?: Date } = {};
  if (from) {
    const d = from.length === 10 ? new Date(from + "T00:00:00.000Z") : new Date(from);
    if (Number.isNaN(d.getTime())) throw new AppError("Invalid from date", HTTP_STATUS.BAD_REQUEST, { code: "VALIDATION_ERROR" });
    range.from = d;
  }
  if (to) {
    // inclusive end-of-day for YYYY-MM-DD
    const d = to.length === 10 ? new Date(to + "T23:59:59.999Z") : new Date(to);
    if (Number.isNaN(d.getTime())) throw new AppError("Invalid to date", HTTP_STATUS.BAD_REQUEST, { code: "VALIDATION_ERROR" });
    range.to = d;
  }
  if (range.from && range.to && range.from > range.to) {
    throw new AppError("from must be before or equal to to", HTTP_STATUS.BAD_REQUEST, { code: "VALIDATION_ERROR" });
  }
  const maxDays = 366;
  if (range.from && range.to) {
    const days = (range.to.getTime() - range.from.getTime()) / (24 * 60 * 60 * 1000);
    if (days > maxDays) {
      throw new AppError("Date range is too large", HTTP_STATUS.BAD_REQUEST, { code: "VALIDATION_ERROR", details: [{ path: "from", message: `Date range cannot exceed ${maxDays} days` }] });
    }
  }
  return range;
};

export const resolveBranchScope = (actor: ReportActorContext, requestedBranchId?: string): { branchObjectId?: Types.ObjectId; scope: { type: "global" } | { type: "branch"; branchId: string } } => {
  if (actor.role === "admin") {
    if (requestedBranchId) {
      if (!Types.ObjectId.isValid(requestedBranchId)) {
        throw new AppError("Invalid branchId", HTTP_STATUS.BAD_REQUEST, { code: "VALIDATION_ERROR" });
      }
      return { branchObjectId: new Types.ObjectId(requestedBranchId), scope: { type: "branch", branchId: requestedBranchId } };
    }
    return { scope: { type: "global" } };
  }
  if (actor.role === "operator") {
    if (!actor.branchId || !Types.ObjectId.isValid(actor.branchId)) {
      throw new AppError("Operator branch assignment is required", HTTP_STATUS.FORBIDDEN, { code: "OPERATOR_BRANCH_REQUIRED" });
    }
    if (requestedBranchId && requestedBranchId !== actor.branchId) {
      throw new AppError("Branch scope is not allowed", HTTP_STATUS.FORBIDDEN, { code: "BRANCH_SCOPE_FORBIDDEN" });
    }
    return { branchObjectId: new Types.ObjectId(actor.branchId), scope: { type: "branch", branchId: actor.branchId } };
  }
  throw new AppError("Insufficient permissions", HTTP_STATUS.FORBIDDEN, { code: "FORBIDDEN" });
};

export const createdAtMatch = (range: { from?: Date; to?: Date }) => {
  if (!range.from && !range.to) return undefined;
  const createdAt: Record<string, Date> = {};
  if (range.from) createdAt.$gte = range.from;
  if (range.to) createdAt.$lte = range.to;
  return createdAt;
};
