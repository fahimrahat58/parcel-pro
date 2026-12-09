import { randomInt } from "node:crypto";

// Excludes I, O, 0, and 1 so IDs remain easy to read/type.
const TRACKING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TRACKING_BODY_LENGTH = 10;

export const TRACKING_ID_PATTERN = /^PP[A-Z0-9]{10}$/;

export const generateTrackingId = (): string => {
  let body = "";
  for (let index = 0; index < TRACKING_BODY_LENGTH; index += 1) {
    body += TRACKING_ALPHABET[randomInt(0, TRACKING_ALPHABET.length)];
  }
  return `PP${body}`;
};

export const normalizeTrackingId = (value: string): string => value.trim().toUpperCase();
