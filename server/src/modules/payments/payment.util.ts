import { createHash, randomBytes } from "node:crypto";

export const generatePaymentTranId = (): string => {
  // 8-64 chars, unique enough; prefix aids support/debugging.
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(6).toString("hex").toUpperCase();
  return `PPT${ts}${rand}`.slice(0, 64);
};

export const hashPayload = (payload: Record<string, unknown>): string => {
  const normalized = Object.keys(payload)
    .sort()
    .map((k) => `${k}=${String(payload[k] ?? "")}`)
    .join("&");
  return createHash("sha256").update(normalized).digest("hex");
};

export const normalizeGatewayAmount = (value: unknown): number | null => {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(String(value).trim());
  if (!Number.isFinite(n)) return null;
  // BDT amounts are integer in our domain; accept "100.00" style from gateway.
  const rounded = Math.round(n * 100) / 100;
  if (!Number.isInteger(rounded)) return null;
  return Math.trunc(rounded);
};

export const toSafeGatewayMeta = (payload: Record<string, unknown>) => {
  // Never store full raw payload; keep only non-sensitive operational fields.
  const allow = [
    "tran_id",
    "val_id",
    "amount",
    "currency",
    "status",
    "tran_date",
    "bank_tran_id",
    "card_type",
    "card_brand",
    "card_issuer",
    "card_issuer_country",
    "risk_level",
    "risk_title",
    "store_amount",
    "currency_type",
    "currency_amount",
  ] as const;
  const out: Record<string, unknown> = {};
  for (const key of allow) {
    const v = payload[key];
    if (v === undefined || v === null || v === "") continue;
    out[key] = String(v).slice(0, 128);
  }
  return out;
};

export const isSameAmount = (expected: number, gateway: unknown): boolean => {
  const normalized = normalizeGatewayAmount(gateway);
  return normalized !== null && normalized === expected;
};
