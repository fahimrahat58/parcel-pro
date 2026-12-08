import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const setBaseEnv = () => {
  process.env.NODE_ENV = "test";
  process.env.PORT = "5000";
  process.env.MONGO_URI = "mongodb://127.0.0.1:27017/parcelpro_test";
  process.env.CORS_ORIGIN = "http://localhost:3000";
  process.env.APP_NAME = "ParcelPro API";
  process.env.JWT_ACCESS_SECRET = "test-access-secret-at-least-32-characters-long";
  process.env.JWT_ACCESS_EXPIRES_IN = "15m";
  process.env.REFRESH_TOKEN_EXPIRES_DAYS = "7";
  process.env.REFRESH_TOKEN_COOKIE_NAME = "pp_refresh";
  process.env.CSRF_COOKIE_NAME = "pp_csrf";
  process.env.COOKIE_SECURE = "false";
  process.env.COOKIE_SAME_SITE = "strict";
  process.env.TRUST_PROXY = "false";
  process.env.PASSWORD_RESET_TOKEN_EXPIRES_MINUTES = "30";
  process.env.PASSWORD_RESET_URL_BASE = "http://localhost:3000/reset-password";
  process.env.RATE_LIMIT_WINDOW_MS = "900000";
  process.env.RATE_LIMIT_MAX = "100";
  process.env.AUTH_RATE_LIMIT_WINDOW_MS = "900000";
  process.env.AUTH_RATE_LIMIT_MAX = "100";
  process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
};

declare global {
  var __parcelproVerifyGoogleIdToken:
    | ((input: { idToken: string; audience: string }) => Promise<{ getPayload(): Record<string, unknown> | undefined }>)
    | undefined;
}

beforeAll(() => setBaseEnv());
beforeEach(() => {
  vi.resetModules();
  setBaseEnv();
  Reflect.deleteProperty(globalThis, "__parcelproVerifyGoogleIdToken");
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "__parcelproVerifyGoogleIdToken");
});

describe("P3-F Google ID token verifier (controlled boundary)", () => {
  it("rejects when GOOGLE_CLIENT_ID is missing", async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    vi.resetModules();
    const { verifyGoogleIdToken } = await import("../modules/auth/google-id-token");
    await expect(verifyGoogleIdToken("token")).rejects.toMatchObject({ statusCode: 503, code: "GOOGLE_AUTH_NOT_CONFIGURED" });
  });

  it("accepts a valid verified payload and normalizes email", async () => {
    globalThis.__parcelproVerifyGoogleIdToken = async () => ({
      getPayload: () => ({
        sub: "google-sub-123",
        email: "  User@Example.COM ",
        email_verified: true,
        iss: "https://accounts.google.com",
        aud: "test-google-client-id.apps.googleusercontent.com",
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    });
    const { verifyGoogleIdToken } = await import("../modules/auth/google-id-token");
    await expect(verifyGoogleIdToken("valid-token")).resolves.toEqual({
      subject: "google-sub-123",
      email: "user@example.com",
      emailVerified: true,
    });
  });

  it("rejects invalid signature/token (verifier throws)", async () => {
    globalThis.__parcelproVerifyGoogleIdToken = async () => {
      throw new Error("invalid signature");
    };
    const { verifyGoogleIdToken } = await import("../modules/auth/google-id-token");
    await expect(verifyGoogleIdToken("bad")).rejects.toMatchObject({ statusCode: 401, code: "GOOGLE_AUTH_INVALID" });
  });

  it("rejects expired token (verifier throws)", async () => {
    globalThis.__parcelproVerifyGoogleIdToken = async () => {
      throw new Error("Token used too late");
    };
    const { verifyGoogleIdToken } = await import("../modules/auth/google-id-token");
    await expect(verifyGoogleIdToken("expired")).rejects.toMatchObject({ statusCode: 401, code: "GOOGLE_AUTH_INVALID" });
  });

  it("rejects wrong issuer", async () => {
    globalThis.__parcelproVerifyGoogleIdToken = async () => ({
      getPayload: () => ({ sub: "s", email: "a@b.com", email_verified: true, iss: "https://evil.example", aud: "x" }),
    });
    const { verifyGoogleIdToken } = await import("../modules/auth/google-id-token");
    await expect(verifyGoogleIdToken("token")).rejects.toMatchObject({ statusCode: 401, code: "GOOGLE_AUTH_INVALID" });
  });

  it("rejects missing subject, missing email, or unverified email", async () => {
    const { verifyGoogleIdToken } = await import("../modules/auth/google-id-token");
    globalThis.__parcelproVerifyGoogleIdToken = async () => ({ getPayload: () => ({ sub: "", email: "a@b.com", email_verified: true, iss: "accounts.google.com" }) });
    await expect(verifyGoogleIdToken("t")).rejects.toMatchObject({ code: "GOOGLE_AUTH_INVALID" });
    globalThis.__parcelproVerifyGoogleIdToken = async () => ({ getPayload: () => ({ sub: "s", email: " ", email_verified: true, iss: "accounts.google.com" }) });
    await expect(verifyGoogleIdToken("t")).rejects.toMatchObject({ code: "GOOGLE_AUTH_INVALID" });
    globalThis.__parcelproVerifyGoogleIdToken = async () => ({ getPayload: () => ({ sub: "s", email: "a@b.com", email_verified: false, iss: "accounts.google.com" }) });
    await expect(verifyGoogleIdToken("t")).rejects.toMatchObject({ code: "GOOGLE_AUTH_INVALID" });
  });

  it("rejects malformed/missing payload", async () => {
    globalThis.__parcelproVerifyGoogleIdToken = async () => ({ getPayload: () => undefined });
    const { verifyGoogleIdToken } = await import("../modules/auth/google-id-token");
    await expect(verifyGoogleIdToken("t")).rejects.toMatchObject({ code: "GOOGLE_AUTH_INVALID" });
  });
});
