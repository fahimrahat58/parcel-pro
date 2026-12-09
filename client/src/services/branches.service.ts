import { apiClient } from "@/lib/api-client";
import type { ApiSuccessResponse, Branch, PaginatedResponse } from "@/types/api";

export interface BranchesQuery {
  page?: number; limit?: number; search?: string; district?: string; isActive?: boolean | ""; sortBy?: string; sortOrder?: "asc"|"desc";
}

function qs(params: Record<string, string | number | boolean | undefined | "">) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "") continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export async function listBranches(query: BranchesQuery) {
  const res = await apiClient.get<ApiSuccessResponse<PaginatedResponse<Branch>>>(`/branches${qs(query as Record<string, string|number|boolean|undefined|"">)}`);
  return res.data;
}

export async function getBranch(id: string) {
  const res = await apiClient.get<ApiSuccessResponse<{ branch: Branch }>>(`/branches/${id}`);
  return res.data.branch;
}

export async function createBranch(input: { name: string; code: string; address: string; district?: string; area?: string; phone?: string; isActive?: boolean; }) {
  const body: Record<string, unknown> = { ...input };
  for (const k of ["district","area","phone"]) if (!body[k]) delete body[k];
  const res = await apiClient.post<ApiSuccessResponse<{ branch: Branch }>>("/branches", body);
  return res.data.branch;
}

export async function updateBranch(id: string, input: Partial<{ name: string; code: string; address: string; district: string; area: string; phone: string; }>) {
  const body: Record<string, unknown> = {};
  for (const [k,v] of Object.entries(input)) { if (v !== undefined && v !== "") body[k] = v; }
  const res = await apiClient.patch<ApiSuccessResponse<{ branch: Branch }>>(`/branches/${id}`, body);
  return res.data.branch;
}

export async function updateBranchStatus(id: string, isActive: boolean) {
  const res = await apiClient.patch<ApiSuccessResponse<{ branch: Branch }>>(`/branches/${id}/status`, { isActive });
  return res.data.branch;
}