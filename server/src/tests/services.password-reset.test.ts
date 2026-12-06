import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";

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

beforeAll(() => setBaseEnv());
beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  setBaseEnv();
});

describe("PasswordResetTokenService (P3-C)", () => {
  it("createToken stores only hash and returns plaintext token for delivery", async () => {
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { passwordResetTokenService } = await import("../modules/password-reset/password-reset.service");
    const userId = new Types.ObjectId();

    const createSpy = vi.spyOn(PasswordResetToken, "create").mockImplementation((docs: unknown) => {
      const doc = Array.isArray(docs) ? (docs[0] as Record<string, unknown>) : (docs as Record<string, unknown>);
      return Promise.resolve([
        { ...doc, _id: new Types.ObjectId(), toObject: () => ({ ...doc, _id: new Types.ObjectId() }) },
      ]) as never;
    });

    const expiresAt = new Date(Date.now() + 60_000);
    const result = await passwordResetTokenService.createToken({
      userId,
      purpose: "password_reset",
      expiresAt,
      requestedIp: "127.0.0.1",
    });

    expect(result.token).toBeTruthy();
    expect(result.record.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(result.record.tokenHash).not.toBe(result.token);
    const payload = createSpy.mock.calls[0]?.[0] as Array<Record<string, unknown>>;
    expect(payload[0]).not.toHaveProperty("token");
    expect(payload[0]?.tokenHash).toBe(result.record.tokenHash);
  });

  it("consumeToken uses atomic one-time-use filter (usedAt/invalidatedAt/expiry)", async () => {
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { passwordResetTokenService } = await import("../modules/password-reset/password-reset.service");
    const now = new Date("2026-03-17T00:00:00.000Z");

    const findOneAndUpdate = vi.spyOn(PasswordResetToken, "findOneAndUpdate").mockReturnValue({
      exec: vi.fn().mockResolvedValue({ _id: new Types.ObjectId(), usedAt: now }),
    } as never);

    await passwordResetTokenService.consumeToken({ token: "plain-token", purpose: "password_reset", now });

    const filter = findOneAndUpdate.mock.calls[0]?.[0] as Record<string, unknown>;
    const update = findOneAndUpdate.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(filter.purpose).toBe("password_reset");
    expect(filter.usedAt).toEqual({ $exists: false });
    expect(filter.invalidatedAt).toEqual({ $exists: false });
    expect(filter.expiresAt).toEqual({ $gt: now });
    expect(update).toEqual({ $set: { usedAt: now } });
  });

  it("consumeToken rejects invalid/expired/used token generically", async () => {
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { passwordResetTokenService } = await import("../modules/password-reset/password-reset.service");

    vi.spyOn(PasswordResetToken, "findOneAndUpdate").mockReturnValue({
      exec: vi.fn().mockResolvedValue(null),
    } as never);

    await expect(
      passwordResetTokenService.consumeToken({ token: "bad", purpose: "staff_invite" }),
    ).rejects.toMatchObject({ code: "INVALID_RESET_TOKEN", statusCode: 400 });
  });

  it("invalidateOutstandingTokensForUser invalidates only active unused tokens for purpose", async () => {
    const { PasswordResetToken } = await import("../modules/password-reset/password-reset.model");
    const { passwordResetTokenService } = await import("../modules/password-reset/password-reset.service");
    const userId = new Types.ObjectId();
    const now = new Date("2026-03-17T00:00:00.000Z");

    const updateMany = vi.spyOn(PasswordResetToken, "updateMany").mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 3 }),
    } as never);

    const count = await passwordResetTokenService.invalidateOutstandingTokensForUser(userId, "staff_invite", now);

    expect(count).toBe(3);
    expect(updateMany).toHaveBeenCalledWith(
      {
        userId,
        purpose: "staff_invite",
        usedAt: { $exists: false },
        invalidatedAt: { $exists: false },
        expiresAt: { $gt: now },
      },
      { $set: { invalidatedAt: now } },
    );
  });
});
