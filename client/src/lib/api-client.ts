export type ApiErrorPayload = {
  success: false;
  error?: { code?: string; message?: string; details?: unknown };
  message?: string;
};

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");

  // Development/test convenience fallback. In production builds the API base URL
  // must be provided explicitly to avoid silently targeting localhost.
  if (process.env.NODE_ENV === "production") {
    throw new Error("NEXT_PUBLIC_API_BASE_URL is required in production builds.");
  }
  return "http://localhost:5000/api/v1";
}

export function getCsrfCookieName(): string {
  return process.env.NEXT_PUBLIC_CSRF_COOKIE_NAME || "pp_csrf";
}

export function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const parts = document.cookie ? document.cookie.split("; ") : [];
  for (const part of parts) {
    const [k, ...rest] = part.split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  accessToken?: string | null;
  skipAuthRefresh?: boolean;
};

let accessTokenGetter: (() => string | null) | null = null;
let accessTokenSetter: ((token: string | null) => void) | null = null;
let refreshHandler: (() => Promise<string | null>) | null = null;
let onUnauthorized: (() => void) | null = null;

export const authTokenBridge = {
  setGetter(fn: () => string | null) { accessTokenGetter = fn; },
  setSetter(fn: (token: string | null) => void) { accessTokenSetter = fn; },
  setRefreshHandler(fn: () => Promise<string | null>) { refreshHandler = fn; },
  setOnUnauthorized(fn: () => void) { onUnauthorized = fn; },
  getAccessToken() { return accessTokenGetter?.() ?? null; },
  setAccessToken(token: string | null) { accessTokenSetter?.(token); },
};

function extractError(payload: unknown, status: number): ApiClientError {
  if (payload && typeof payload === "object") {
    const p = payload as ApiErrorPayload;
    const message = p.error?.message || p.message || `Request failed (${status})`;
    return new ApiClientError(message, status, p.error?.code, p.error?.details);
  }
  if (typeof payload === "string" && payload) return new ApiClientError(payload, status);
  return new ApiClientError(`Request failed (${status})`, status);
}

async function parsePayload(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) return response.json();
  const text = await response.text();
  return text || null;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, accessToken, skipAuthRefresh, ...init } = options;
  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(init.headers);
  if (body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const token = accessToken !== undefined ? accessToken : accessTokenGetter?.() ?? null;
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const doFetch = () => fetch(url, {
    ...init,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: "include",
  });

  let response = await doFetch();
  let payload = await parsePayload(response);

  if (response.status === 401 && !skipAuthRefresh && refreshHandler) {
    const refreshed = await refreshHandler();
    if (refreshed) {
      headers.set("Authorization", `Bearer ${refreshed}`);
      response = await doFetch();
      payload = await parsePayload(response);
    } else {
      onUnauthorized?.();
    }
  }

  if (!response.ok) throw extractError(payload, response.status);
  return payload as T;
}

export const apiClient = {
  get<T>(path: string, options?: RequestOptions) { return request<T>(path, { ...options, method: "GET" }); },
  post<T>(path: string, body?: unknown, options?: RequestOptions) { return request<T>(path, { ...options, method: "POST", body }); },
  patch<T>(path: string, body?: unknown, options?: RequestOptions) { return request<T>(path, { ...options, method: "PATCH", body }); },
};