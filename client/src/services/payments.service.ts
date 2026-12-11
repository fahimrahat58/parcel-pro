import { apiClient } from "@/lib/api-client";
import type { ApiSuccessResponse, PaginatedResponse, Payment, PaymentInitiationResult } from "@/types/api";

export async function initiateSslCommerzPayment(input: { parcelId: string; idempotencyKey?: string }) {
  const res = await apiClient.post<ApiSuccessResponse<PaymentInitiationResult>>("/payments/sslcommerz/initiate", input);
  return res.data;
}

export async function getPaymentByTranId(tranId: string) {
  const res = await apiClient.get<ApiSuccessResponse<{ payment: Payment }>>(`/payments/by-tran/${encodeURIComponent(tranId)}`);
  return res.data.payment;
}

export async function getPayment(id: string) {
  const res = await apiClient.get<ApiSuccessResponse<{ payment: Payment }>>(`/payments/${id}`);
  return res.data.payment;
}

export async function listPayments(query?: { page?: number; limit?: number; status?: string; parcelId?: string }) {
  const sp = new URLSearchParams();
  if (query?.page) sp.set("page", String(query.page));
  if (query?.limit) sp.set("limit", String(query.limit));
  if (query?.status) sp.set("status", query.status);
  if (query?.parcelId) sp.set("parcelId", query.parcelId);
  const qs = sp.toString();
  const res = await apiClient.get<ApiSuccessResponse<PaginatedResponse<Payment>>>(`/payments${qs ? `?${qs}` : ""}`);
  return res.data;
}
