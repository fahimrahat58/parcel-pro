import { createHash, randomBytes } from "node:crypto";

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export const sha256 = (value: string): string => createHash("sha256").update(value, "utf8").digest("hex");

export const generateOpaqueToken = (bytes = 48): string => randomBytes(bytes).toString("base64url");

export const sanitizeText = (value: unknown, maxLength: number): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
};
