export type ReportActorContext = {
  userId: string;
  role: "customer" | "operator" | "admin";
  branchId?: string;
};

export type DateRange = { from?: Date; to?: Date };

export type SummaryReport = {
  range: { from?: string; to?: string };
  scope: { type: "global" } | { type: "branch"; branchId: string };
  parcels: {
    total: number;
    byStatus: Record<string, number>;
    delivered: number;
    inTransit: number;
    cancelled: number;
  };
  cod: {
    totalRecords: number;
    totalAmountDue: number;
    totalAmountCollected: number;
    pendingCount: number;
    collectedCount: number;
    pendingAmount: number;
  };
  payments?: {
    total: number;
    paidCount: number;
    pendingCount: number;
    failedCount: number;
    cancelledCount: number;
    totalPaidAmount: number;
    pendingAmount: number;
  };
};
