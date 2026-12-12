import { Parcel } from "../parcels/parcel.model";
import { CodRecord } from "../parcels/cod-record.model";
import { Payment } from "../payments/payment.model";
import { createdAtMatch, parseDateRange, resolveBranchScope } from "./report.utils";
import type { ReportActorContext, SummaryReport } from "./report.types";
import type { CodReportQuery, ParcelReportQuery, PaymentReportQuery, SummaryReportQuery } from "./report.validation";
import { AppError } from "../../errors/AppError";

const parcelStatusKeys = [
  "booked",
  "received_at_origin",
  "in_transit",
  "received_at_destination",
  "out_for_delivery",
  "delivered",
  "delivery_failed",
  "cancelled",
] as const;

export class ReportService {
  async summary(query: SummaryReportQuery, actor: ReportActorContext): Promise<SummaryReport> {
    const range = parseDateRange(query.from, query.to);
    const { branchObjectId, scope } = resolveBranchScope(actor, query.branchId);
    const createdAt = createdAtMatch(range);

    const parcelMatch: Record<string, unknown> = {};
    if (createdAt) parcelMatch.createdAt = createdAt;
    // Use current branch as the operational branch scope for parcel/COD reporting.
    if (branchObjectId) parcelMatch.currentBranchId = branchObjectId;

    const codMatch: Record<string, unknown> = {};
    if (createdAt) codMatch.createdAt = createdAt;
    if (branchObjectId) codMatch.branchId = branchObjectId;

    const [parcelAgg, codAgg] = await Promise.all([
      Parcel.aggregate([
        { $match: parcelMatch },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]).exec(),
      CodRecord.aggregate([
        { $match: codMatch },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            amountDue: { $sum: "$amountDue" },
            amountCollected: { $sum: "$amountCollected" },
          },
        },
      ]).exec(),
    ]);

    const byStatus: Record<string, number> = {};
    for (const k of parcelStatusKeys) byStatus[k] = 0;
    let total = 0;
    for (const row of parcelAgg as Array<{ _id: string; count: number }>) {
      byStatus[row._id] = row.count;
      total += row.count;
    }

    let codTotalRecords = 0;
    let codAmountDue = 0;
    let codAmountCollected = 0;
    let pendingCount = 0;
    let collectedCount = 0;
    let pendingAmount = 0;
    for (const row of codAgg as Array<{ _id: string; count: number; amountDue: number; amountCollected: number }>) {
      codTotalRecords += row.count;
      codAmountDue += row.amountDue ?? 0;
      codAmountCollected += row.amountCollected ?? 0;
      if (row._id === "pending") {
        pendingCount += row.count;
        pendingAmount += Math.max(0, (row.amountDue ?? 0) - (row.amountCollected ?? 0));
      }
      if (row._id === "collected") collectedCount += row.count;
    }

    const out: SummaryReport = {
      range: { ...(range.from ? { from: range.from.toISOString() } : {}), ...(range.to ? { to: range.to.toISOString() } : {}) },
      scope,
      parcels: {
        total,
        byStatus,
        delivered: byStatus.delivered ?? 0,
        inTransit: (byStatus.received_at_origin ?? 0) + (byStatus.in_transit ?? 0) + (byStatus.received_at_destination ?? 0) + (byStatus.out_for_delivery ?? 0),
        cancelled: byStatus.cancelled ?? 0,
      },
      cod: {
        totalRecords: codTotalRecords,
        totalAmountDue: codAmountDue,
        totalAmountCollected: codAmountCollected,
        pendingCount,
        collectedCount,
        pendingAmount,
      },
    };

    if (actor.role === "admin") {
      const payMatch: Record<string, unknown> = {};
      if (createdAt) payMatch.createdAt = createdAt;
      const payAgg = await Payment.aggregate([
        { $match: payMatch },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            amount: { $sum: "$amount" },
          },
        },
      ]).exec();
      const payments = { total: 0, paidCount: 0, pendingCount: 0, failedCount: 0, cancelledCount: 0, totalPaidAmount: 0, pendingAmount: 0 };
      for (const row of payAgg as Array<{ _id: string; count: number; amount: number }>) {
        payments.total += row.count;
        if (row._id === "paid") { payments.paidCount += row.count; payments.totalPaidAmount += row.amount ?? 0; }
        if (row._id === "pending" || row._id === "initiated" || row._id === "validating") { payments.pendingCount += row.count; payments.pendingAmount += row.amount ?? 0; }
        if (row._id === "failed" || row._id === "expired") payments.failedCount += row.count;
        if (row._id === "cancelled") payments.cancelledCount += row.count;
      }
      out.payments = payments;
    }

    return out;
  }

  async parcels(query: ParcelReportQuery, actor: ReportActorContext) {
    const range = parseDateRange(query.from, query.to);
    const { branchObjectId, scope } = resolveBranchScope(actor, query.branchId);
    const createdAt = createdAtMatch(range);
    const match: Record<string, unknown> = {};
    if (createdAt) match.createdAt = createdAt;
    if (branchObjectId) match.currentBranchId = branchObjectId;
    if (query.status) match.status = query.status;
    if (query.paymentType) match.paymentType = query.paymentType;

    const rows = await Parcel.aggregate([
      { $match: match },
      { $group: { _id: { status: "$status", paymentType: "$paymentType" }, count: { $sum: 1 } } },
      { $sort: { "_id.status": 1, "_id.paymentType": 1 } },
    ]).exec();

    const total = (rows as Array<{ count: number }>).reduce((s, r) => s + r.count, 0);
    return {
      range: { ...(range.from ? { from: range.from.toISOString() } : {}), ...(range.to ? { to: range.to.toISOString() } : {}) },
      scope,
      total,
      items: (rows as Array<{ _id: { status: string; paymentType: string }; count: number }>).map((r) => ({ status: r._id.status, paymentType: r._id.paymentType, count: r.count })),
    };
  }

  async cod(query: CodReportQuery, actor: ReportActorContext) {
    const range = parseDateRange(query.from, query.to);
    const { branchObjectId, scope } = resolveBranchScope(actor, query.branchId);
    const createdAt = createdAtMatch(range);
    const match: Record<string, unknown> = {};
    if (createdAt) match.createdAt = createdAt;
    if (branchObjectId) match.branchId = branchObjectId;

    const rows = await CodRecord.aggregate([
      { $match: match },
      { $group: { _id: "$status", count: { $sum: 1 }, amountDue: { $sum: "$amountDue" }, amountCollected: { $sum: "$amountCollected" } } },
      { $sort: { _id: 1 } },
    ]).exec();

    const items = (rows as Array<{ _id: string; count: number; amountDue: number; amountCollected: number }>).map((r) => ({
      status: r._id,
      count: r.count,
      amountDue: r.amountDue ?? 0,
      amountCollected: r.amountCollected ?? 0,
      pendingAmount: Math.max(0, (r.amountDue ?? 0) - (r.amountCollected ?? 0)),
    }));
    return {
      range: { ...(range.from ? { from: range.from.toISOString() } : {}), ...(range.to ? { to: range.to.toISOString() } : {}) },
      scope,
      totals: {
        count: items.reduce((s, i) => s + i.count, 0),
        amountDue: items.reduce((s, i) => s + i.amountDue, 0),
        amountCollected: items.reduce((s, i) => s + i.amountCollected, 0),
        pendingAmount: items.reduce((s, i) => s + i.pendingAmount, 0),
      },
      items,
    };
  }

  async payments(query: PaymentReportQuery, actor: ReportActorContext) {
    if (actor.role !== "admin") {
      throw new AppError("Insufficient permissions", 403, { code: "FORBIDDEN" });
    }
    const range = parseDateRange(query.from, query.to);
    const createdAt = createdAtMatch(range);
    const match: Record<string, unknown> = {};
    if (createdAt) match.createdAt = createdAt;
    if (query.status) match.status = query.status;

    const rows = await Payment.aggregate([
      { $match: match },
      { $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } },
      { $sort: { _id: 1 } },
    ]).exec();

    const items = (rows as Array<{ _id: string; count: number; amount: number }>).map((r) => ({ status: r._id, count: r.count, amount: r.amount ?? 0 }));
    return {
      range: { ...(range.from ? { from: range.from.toISOString() } : {}), ...(range.to ? { to: range.to.toISOString() } : {}) },
      scope: { type: "global" as const },
      totals: {
        count: items.reduce((s, i) => s + i.count, 0),
        amount: items.reduce((s, i) => s + i.amount, 0),
        paidAmount: items.filter((i) => i.status === "paid").reduce((s, i) => s + i.amount, 0),
      },
      items,
    };
  }
}

export const reportService = new ReportService();
