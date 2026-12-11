import { apiClient } from "@/lib/api-client";
import type { ApiSuccessResponse, AuditLog, PaginatedResponse } from "@/types/api";

export interface AuditLogsQuery { page?: number; limit?: number; action?: string; entityType?: string; entityId?: string; actorUserId?: string; from?: string; to?: string; sortOrder?: "asc"|"desc"; }
function qs(params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k,v] of Object.entries(params)) { if (v !== undefined && v !== "") sp.set(k, String(v)); }
  const s = sp.toString(); return s ? `?${s}` : "";
}
export async function listAuditLogs(query: AuditLogsQuery = {}) {
  const res = await apiClient.get<ApiSuccessResponse<PaginatedResponse<AuditLog>>>(`/audit-logs${qs(query as Record<string,string|number|undefined>)}`);
  return res.data;
}
export async function getAuditLog(id: string) {
  const res = await apiClient.get<ApiSuccessResponse<{ auditLog: AuditLog }>>(`/audit-logs/${id}`);
  return res.data.auditLog;
}
