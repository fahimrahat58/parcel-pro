import { apiClient, readCookie, getCsrfCookieName, ApiClientError, authTokenBridge } from "@/lib/api-client";
import type { ApiSuccessResponse, AuthPayload, AuthUser } from "@/types/api";

export async function registerCustomer(input: { name: string; email: string; phone?: string; password: string }) {
  return apiClient.post<ApiSuccessResponse<null>>("/auth/register", input, { skipAuthRefresh: true });
}

export async function loginCustomer(input: { email: string; password: string }) {
  return apiClient.post<ApiSuccessResponse<AuthPayload>>("/auth/login", input, { skipAuthRefresh: true });
}

export async function googleLogin(input: { idToken: string }) {
  return apiClient.post<ApiSuccessResponse<AuthPayload>>("/auth/google", input, { skipAuthRefresh: true });
}

export async function staffLogin(input: { email: string; password: string }) {
  return apiClient.post<ApiSuccessResponse<AuthPayload>>("/auth/staff/login", input, { skipAuthRefresh: true });
}

export async function forgotPassword(input: { email: string }) {
  return apiClient.post<ApiSuccessResponse<null>>("/auth/forgot-password", input, { skipAuthRefresh: true });
}

export async function resetPassword(input: { token: string; newPassword: string }) {
  return apiClient.post<ApiSuccessResponse<null>>("/auth/reset-password", input, { skipAuthRefresh: true });
}

export async function refreshSession(): Promise<AuthPayload | null> {
  const csrf = readCookie(getCsrfCookieName());
  if (!csrf) return null;
  try {
    const res = await apiClient.post<ApiSuccessResponse<AuthPayload>>("/auth/refresh", undefined, {
      skipAuthRefresh: true,
      headers: { "X-CSRF-Token": csrf },
    });
    return res.data;
  } catch (e) {
    if (e instanceof ApiClientError && (e.status === 401 || e.status === 403)) return null;
    return null;
  }
}

export async function fetchMe(accessToken?: string | null) {
  const res = await apiClient.get<ApiSuccessResponse<{ user: AuthUser }>>("/auth/me", {
    accessToken,
    skipAuthRefresh: true,
  });
  return res.data.user;
}

export async function updateMyProfile(input: { name?: string; phone?: string | null; profileImageUrl?: string | null }) {
  const res = await apiClient.patch<ApiSuccessResponse<{ user: AuthUser }>>("/users/me/profile", input);
  return res.data.user;
}

export async function logout(): Promise<void> {
  const csrf = readCookie(getCsrfCookieName());
  try {
    await apiClient.post<ApiSuccessResponse<null>>("/auth/logout", undefined, {
      skipAuthRefresh: true,
      headers: csrf ? { "X-CSRF-Token": csrf } : undefined,
    });
  } catch {
    // Idempotent logout; clear local state regardless.
  } finally {
    authTokenBridge.setAccessToken(null);
  }
}

export async function logoutAll(): Promise<void> {
  await apiClient.post<ApiSuccessResponse<null>>("/auth/logout-all", undefined, { skipAuthRefresh: true });
  authTokenBridge.setAccessToken(null);
}
