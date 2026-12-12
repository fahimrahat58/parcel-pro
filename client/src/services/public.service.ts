import { apiClient } from "@/lib/api-client";
import type { ApiSuccessResponse, ParcelQuote, PublicBranch } from "@/types/api";

export interface PublicBranchesQuery { page?: number; limit?: number; search?: string; district?: string; }
function qs(params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) { if (v !== undefined && String(v).trim() !== "") sp.set(k, String(v)); }
  const s = sp.toString(); return s ? `?${s}` : "";
}

export async function listPublicBranches(query: PublicBranchesQuery = {}) {
  const res = await apiClient.get<ApiSuccessResponse<{ items: PublicBranch[] }>>(`/public/branches${qs(query as Record<string, string|number|undefined>)}`);
  return res.data.items;
}

export async function quotePublicParcel(input: { originBranchId: string; destinationBranchId: string; weightKg: number }) {
  const res = await apiClient.post<ApiSuccessResponse<{ pricing: ParcelQuote }>>(`/public/parcels/quote`, input, { skipAuthRefresh: true });
  return res.data.pricing;
}
