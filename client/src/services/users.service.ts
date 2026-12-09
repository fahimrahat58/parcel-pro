import { apiClient } from "@/lib/api-client";
import type { ApiSuccessResponse, PaginatedResponse, AdminUser, UserRole, UserStatus } from "@/types/api";

export interface UsersQuery {
  page?: number; limit?: number; search?: string; role?: UserRole | ""; status?: UserStatus | ""; branchId?: string; sortBy?: string; sortOrder?: "asc"|"desc";
}

function qs(params: Record<string, string | number | undefined | "">) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export async function listUsers(query: UsersQuery) {
  const res = await apiClient.get<ApiSuccessResponse<PaginatedResponse<AdminUser>>>(`/admin/users${qs(query as Record<string, string|number|undefined|"">)}`);
  return res.data;
}

export async function getUser(id: string) {
  const res = await apiClient.get<ApiSuccessResponse<{ user: AdminUser }>>(`/admin/users/${id}`);
  return res.data.user;
}

export async function createStaffUser(input: { name: string; email: string; phone?: string; role: "operator"|"admin"; branchId?: string; password: string; mustChangePassword: boolean; }) {
  const body: Record<string, unknown> = { ...input };
  if (!body.phone) delete body.phone;
  if (!body.branchId) delete body.branchId;
  const res = await apiClient.post<ApiSuccessResponse<{ user: AdminUser }>>("/admin/users/staff", body);
  return res.data.user;
}

export async function updateUserStatus(id: string, status: UserStatus) {
  const res = await apiClient.patch<ApiSuccessResponse<{ user: AdminUser }>>(`/admin/users/${id}/status`, { status });
  return res.data.user;
}

export async function assignOperatorBranch(id: string, branchId: string) {
  const res = await apiClient.patch<ApiSuccessResponse<{ user: AdminUser }>>(`/admin/users/${id}/branch`, { branchId });
  return res.data.user;
}