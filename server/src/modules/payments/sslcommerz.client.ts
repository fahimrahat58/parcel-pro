import { env, getSslCommerzInitUrl, getSslCommerzValidationUrl, isSslCommerzConfigured } from "../../config/env";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import type { SslCommerzInitResponse, SslCommerzValidationResponse } from "./payment.interface";

const withTimeout = async (url: string, init: RequestInit, timeoutMs: number) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const ensureConfigured = () => {
  if (!isSslCommerzConfigured(env)) {
    throw new AppError("SSLCommerz is not configured", HTTP_STATUS.SERVICE_UNAVAILABLE, {
      code: "PAYMENT_GATEWAY_NOT_CONFIGURED",
    });
  }
};

const parseJsonSafe = async (res: Response): Promise<Record<string, unknown>> => {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new AppError("Invalid response from payment gateway", HTTP_STATUS.BAD_GATEWAY, {
      code: "PAYMENT_GATEWAY_INVALID_RESPONSE",
    });
  }
};

export interface SslCommerzInitPayload {
  tran_id: string;
  total_amount: number;
  currency: "BDT";
  success_url: string;
  fail_url: string;
  cancel_url: string;
  ipn_url: string;
  product_name: string;
  product_category: string;
  product_profile: "general";
  cus_name: string;
  cus_email: string;
  cus_add1: string;
  cus_city: string;
  cus_postcode: string;
  cus_country: string;
  cus_phone: string;
  shipping_method: "NO";
  num_of_item: number;
  value_a?: string; // parcelId
  value_b?: string; // customerId
}

export const initiateSslCommerzSession = async (
  payload: SslCommerzInitPayload,
): Promise<SslCommerzInitResponse> => {
  ensureConfigured();

  const body = new URLSearchParams();
  body.set("store_id", env.SSLCOMMERZ_STORE_ID as string);
  body.set("store_passwd", env.SSLCOMMERZ_STORE_PASSWORD as string);
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null) continue;
    body.set(key, String(value));
  }

  let res: Response;
  try {
    res = await withTimeout(
      getSslCommerzInitUrl(env),
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      },
      env.SSLCOMMERZ_REQUEST_TIMEOUT_MS,
    );
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    throw new AppError(
      isAbort ? "Payment gateway request timed out" : "Payment gateway request failed",
      HTTP_STATUS.BAD_GATEWAY,
      { code: isAbort ? "PAYMENT_GATEWAY_TIMEOUT" : "PAYMENT_GATEWAY_UNAVAILABLE" },
    );
  }

  if (!res.ok) {
    throw new AppError("Payment gateway initialization failed", HTTP_STATUS.BAD_GATEWAY, {
      code: "PAYMENT_GATEWAY_INIT_FAILED",
    });
  }

  return (await parseJsonSafe(res)) as SslCommerzInitResponse;
};

export const validateSslCommerzTransaction = async (params: {
  valId: string;
}): Promise<SslCommerzValidationResponse> => {
  ensureConfigured();
  const url = new URL(getSslCommerzValidationUrl(env));
  url.searchParams.set("val_id", params.valId);
  url.searchParams.set("store_id", env.SSLCOMMERZ_STORE_ID as string);
  url.searchParams.set("store_passwd", env.SSLCOMMERZ_STORE_PASSWORD as string);
  url.searchParams.set("format", "json");

  let res: Response;
  try {
    res = await withTimeout(url.toString(), { method: "GET" }, env.SSLCOMMERZ_REQUEST_TIMEOUT_MS);
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    throw new AppError(
      isAbort ? "Payment gateway validation timed out" : "Payment gateway validation failed",
      HTTP_STATUS.BAD_GATEWAY,
      { code: isAbort ? "PAYMENT_GATEWAY_TIMEOUT" : "PAYMENT_GATEWAY_UNAVAILABLE" },
    );
  }

  if (!res.ok) {
    throw new AppError("Payment gateway validation failed", HTTP_STATUS.BAD_GATEWAY, {
      code: "PAYMENT_GATEWAY_VALIDATION_FAILED",
    });
  }

  return (await parseJsonSafe(res)) as SslCommerzValidationResponse;
};
