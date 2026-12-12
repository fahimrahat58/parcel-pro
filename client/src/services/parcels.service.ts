import { apiClient } from "@/lib/api-client";
import type { ApiSuccessResponse, CodRecord, PaginatedResponse, Parcel, ParcelEvent, ParcelQuote, PublicTracking, ParcelBranchSummary } from "@/types/api";
import type { BookingValues } from "@/schemas/parcel";

export interface ParcelsQuery {
  page?: number; limit?: number; search?: string; status?: string; paymentStatus?: string; codStatus?: string; branchId?: string; view?: string; fromDate?: string; toDate?: string; sortBy?: string; sortOrder?: "asc"|"desc";
}

function qs(params: Record<string, string | number | boolean | undefined | "">) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) { if (v === undefined || v === "") continue; sp.set(k, String(v)); }
  const s = sp.toString(); return s ? `?${s}` : "";
}

export async function listBookingBranches() {
  const res = await apiClient.get<ApiSuccessResponse<{ items: ParcelBranchSummary[] }>>("/parcels/branches");
  return res.data.items;
}

export async function quoteParcel(input: { originBranchId: string; destinationBranchId: string; weightKg: number }) {
  const res = await apiClient.post<ApiSuccessResponse<{ pricing: ParcelQuote }>>("/parcels/quote", input);
  return res.data.pricing;
}

export async function createParcel(input: BookingValues & { idempotencyKey?: string }) {
  const res = await apiClient.post<ApiSuccessResponse<{ parcel: Parcel }>>("/parcels", input);
  return res.data.parcel;
}

export async function listParcels(query: ParcelsQuery) {
  const res = await apiClient.get<ApiSuccessResponse<PaginatedResponse<Parcel>>>(`/parcels${qs(query as Record<string,string|number|boolean|undefined|"">)}`);
  return res.data;
}

export async function getParcel(id: string) {
  const res = await apiClient.get<ApiSuccessResponse<{ parcel: Parcel; codRecord?: CodRecord }>>(`/parcels/${id}`);
  return res.data;
}

export async function getParcelEvents(id: string) {
  const res = await apiClient.get<ApiSuccessResponse<{ items: ParcelEvent[] }>>(`/parcels/${id}/events`);
  return res.data.items;
}

export async function transitionParcelStatus(id: string, input: { toStatus: string; note?: string }) {
  const res = await apiClient.post<ApiSuccessResponse<{ parcel: Parcel; codRecord?: CodRecord }>>(`/parcels/${id}/status`, input);
  return res.data;
}

export async function cancelParcel(id: string, input: { reason: string }) {
  const res = await apiClient.post<ApiSuccessResponse<{ parcel: Parcel; codRecord?: CodRecord }>>(`/parcels/${id}/cancel`, input);
  return res.data;
}

export async function collectCod(id: string, input: { amountCollected: number }) {
  const res = await apiClient.post<ApiSuccessResponse<{ parcel: Parcel; codRecord?: CodRecord }>>(`/parcels/${id}/cod/collect`, input);
  return res.data;
}

export async function trackParcel(trackingId: string) {
  const res = await apiClient.get<ApiSuccessResponse<{ tracking: PublicTracking }>>(`/parcels/track/${encodeURIComponent(trackingId.trim().toUpperCase())}`, { skipAuthRefresh: true });
  return res.data.tracking;
}
