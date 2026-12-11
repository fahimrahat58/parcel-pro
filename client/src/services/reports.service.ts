import { apiClient } from "@/lib/api-client";
import type { ApiSuccessResponse, CodReport, ParcelReport, PaymentReport, SummaryReport } from "@/types/api";

export interface ReportQuery { from?: string; to?: string; branchId?: string; status?: string; paymentType?: string; }
function qs(params: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k,v] of Object.entries(params)) { if (v) sp.set(k, v); }
  const s = sp.toString(); return s ? `?${s}` : "";
}
export async function getSummary(query: ReportQuery = {}) {
  const res = await apiClient.get<ApiSuccessResponse<SummaryReport>>(`/reports/summary${qs(query as Record<string,string|undefined>)}`);
  return res.data;
}
export async function getParcelReport(query: ReportQuery = {}) {
  const res = await apiClient.get<ApiSuccessResponse<ParcelReport>>(`/reports/parcels${qs(query as Record<string,string|undefined>)}`);
  return res.data;
}
export async function getCodReport(query: ReportQuery = {}) {
  const res = await apiClient.get<ApiSuccessResponse<CodReport>>(`/reports/cod${qs(query as Record<string,string|undefined>)}`);
  return res.data;
}
export async function getPaymentReport(query: ReportQuery = {}) {
  const res = await apiClient.get<ApiSuccessResponse<PaymentReport>>(`/reports/payments${qs(query as Record<string,string|undefined>)}`);
  return res.data;
}
