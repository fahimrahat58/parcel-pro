export const REPORT_SORT_FIELDS = ["createdAt"] as const;
export type ReportSortField = (typeof REPORT_SORT_FIELDS)[number];
