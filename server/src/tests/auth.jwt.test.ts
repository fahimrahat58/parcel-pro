import jwt from "jsonwebtoken";
import { beforeAll, describe, expect, it } from "vitest";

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
  process.env.AUTH_RATE_LIMIT_MAX = "10";
};

beforeAll(() => {
  setBaseEnv();
});

describe("P3-D access tokens (session-bound)", () => {
  it("signs and verifies a short-lived access token with the expected claims including sid", async () => {
    const { signAccessToken, verifyAccessToken, getAccessTokenExpiresInSeconds } = await import("../utils/jwt");
    const token = signAccessToken({
      userId: "65f1f2f3f4f5f6f7f8f9f0a1",
      role: "customer",
      tokenVersion: 3,
      sessionId: "65f1f2f3f4f5f6f7f8f9f0b2",
    });

    const claims = verifyAccessToken(token);
    expect(claims).toMatchObject({
      sub: "65f1f2f3f4f5f6f7f8f9f0a1",
      role: "customer",
      tokenVersion: 3,
      sid: "65f1f2f3f4f5f6f7f8f9f0b2",
      type: "access",
    });
    expect(getAccessTokenExpiresInSeconds()).toBe(15 * 60);
  });

  it("rejects tampered, wrong-secret, expired, wrong-type, and missing/malformed sid tokens", async () => {
    const { env } = await import("../config");
    const { signAccessToken, verifyAccessToken } = await import("../utils/jwt");

    const token = signAccessToken({
      userId: "65f1f2f3f4f5f6f7f8f9f0a1",
      role: "customer",
      tokenVersion: 0,
      sessionId: "65f1f2f3f4f5f6f7f8f9f0b2",
    });

    expect(() => verifyAccessToken(`${token}tampered`)).toThrow();

    const wrongSecret = jwt.sign(
      { sub: "65f1f2f3f4f5f6f7f8f9f0a1", role: "customer", tokenVersion: 0, sid: "65f1f2f3f4f5f6f7f8f9f0b2", type: "access" },
      "a-different-secret-that-is-at-least-32-characters",
      { algorithm: "HS256", expiresIn: "15m" },
    );
    expect(() => verifyAccessToken(wrongSecret)).toThrow();

    const expired = jwt.sign(
      { sub: "65f1f2f3f4f5f6f7f8f9f0a1", role: "customer", tokenVersion: 0, sid: "65f1f2f3f4f5f6f7f8f9f0b2", type: "access" },
      env.JWT_ACCESS_SECRET,
      { algorithm: "HS256", expiresIn: -1 },
    );
    expect(() => verifyAccessToken(expired)).toThrow();

    const wrongType = jwt.sign(
      { sub: "65f1f2f3f4f5f6f7f8f9f0a1", role: "customer", tokenVersion: 0, sid: "65f1f2f3f4f5f6f7f8f9f0b2", type: "refresh" },
      env.JWT_ACCESS_SECRET,
      { algorithm: "HS256", expiresIn: "15m" },
    );
    expect(() => verifyAccessToken(wrongType)).toThrow();

    const missingSid = jwt.sign(
      { sub: "65f1f2f3f4f5f6f7f8f9f0a1", role: "customer", tokenVersion: 0, type: "access" },
      env.JWT_ACCESS_SECRET,
      { algorithm: "HS256", expiresIn: "15m" },
    );
    expect(() => verifyAccessToken(missingSid)).toThrow();

    const emptySid = jwt.sign(
      { sub: "65f1f2f3f4f5f6f7f8f9f0a1", role: "customer", tokenVersion: 0, sid: "", type: "access" },
      env.JWT_ACCESS_SECRET,
      { algorithm: "HS256", expiresIn: "15m" },
    );
    expect(() => verifyAccessToken(emptySid)).toThrow();

    const nonStringSid = jwt.sign(
      { sub: "65f1f2f3f4f5f6f7f8f9f0a1", role: "customer", tokenVersion: 0, sid: 123, type: "access" },
      env.JWT_ACCESS_SECRET,
      { algorithm: "HS256", expiresIn: "15m" },
    );
    expect(() => verifyAccessToken(nonStringSid)).toThrow();
  });
});
