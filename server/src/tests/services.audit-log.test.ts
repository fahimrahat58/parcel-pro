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

describe("AuditLogService (P3-C)", () => {
  it("sanitizes sensitive metadata keys and preserves safe fields", async () => {
    const { AuditLog } = await import("../modules/audit/audit-log.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");

    const createSpy = vi.spyOn(AuditLog, "create").mockImplementation((doc: unknown) => {
      const payload = doc as Record<string, unknown>;
      return Promise.resolve({ toObject: () => ({ ...payload, _id: new Types.ObjectId() }) }) as never;
    });

    await auditLogService.create({
      action: "AUTH_LOGIN_SUCCESS",
      actorUserId: new Types.ObjectId().toString(),
      actorRole: "customer",
      entityType: "user",
      entityId: new Types.ObjectId().toString(),
      summary: "User logged in",
      metadata: {
        email: "user@example.com",
        password: "secret",
        passwordHash: "hash",
        refreshToken: "rt",
        accessToken: "at",
        nested: { authorization: "Bearer abc", note: "ok" },
      },
      ip: "127.0.0.1",
      userAgent: "vitest",
    });

    const payload = createSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    const metadata = payload.metadata as Record<string, unknown>;
    expect(metadata.email).toBe("user@example.com");
    expect(metadata.password).toBe("[REDACTED]");
    expect(metadata.passwordHash).toBe("[REDACTED]");
    expect(metadata.refreshToken).toBe("[REDACTED]");
    expect(metadata.accessToken).toBe("[REDACTED]");
    expect((metadata.nested as Record<string, unknown>).authorization).toBe("[REDACTED]");
    expect((metadata.nested as Record<string, unknown>).note).toBe("ok");
  });

  it("redacts common key variations and sanitizes arrays/circular refs", async () => {
    const { AuditLog } = await import("../modules/audit/audit-log.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");

    const createSpy = vi.spyOn(AuditLog, "create").mockImplementation((doc: unknown) => {
      const payload = doc as Record<string, unknown>;
      return Promise.resolve({ toObject: () => ({ ...payload, _id: new Types.ObjectId() }) }) as never;
    });

    const circular: Record<string, unknown> = { name: "loop" };
    circular.self = circular;

    await auditLogService.create({
      action: "AUTH_LOGIN_SUCCESS",
      entityType: "user",
      entityId: "u1",
      summary: "test",
      metadata: {
        apiKey: "k",
        jwt: "j",
        otp: "1234",
        credential: "c",
        privateKey: "pk",
        authentication: "auth-secret",
        list: [{ authorization: "Bearer x", ok: true }],
        circular,
        big: "x".repeat(2000),
      },
    });

    const metadata = (createSpy.mock.calls[0]?.[0] as Record<string, unknown>).metadata as Record<string, unknown>;
    expect(metadata.apiKey).toBe("[REDACTED]");
    expect(metadata.jwt).toBe("[REDACTED]");
    expect(metadata.otp).toBe("[REDACTED]");
    expect(metadata.credential).toBe("[REDACTED]");
    expect(metadata.privateKey).toBe("[REDACTED]");
    expect(metadata.authentication).toBe("[REDACTED]");
    expect(((metadata.list as unknown[])[0] as Record<string, unknown>).authorization).toBe("[REDACTED]");
    expect(((metadata.circular as Record<string, unknown>).self)).toBe("[REDACTED_CIRCULAR]");
    expect((metadata.big as string).length).toBeLessThanOrEqual(500);
  });

  it("enforces depth, total-size limits, and drops unsupported values", async () => {
    const { sanitizeAuditMetadata } = await import("../modules/audit/audit-log.service");

    const deep = { l1: { l2: { l3: { l4: { l5: "too deep" } } } } };
    const deepOut = sanitizeAuditMetadata(deep) as Record<string, unknown>;
    expect(JSON.stringify(deepOut)).toContain("[REDACTED_DEPTH]");

    const big: Record<string, unknown> = {};
    for (let i = 0; i < 12; i += 1) big[`field${i}`] = "x".repeat(500);
    const bigOut = sanitizeAuditMetadata(big) as Record<string, unknown>;
    expect(bigOut._truncated).toBe(true);
    expect(JSON.stringify(bigOut).length).toBeLessThan(6000);

    const unsupported = sanitizeAuditMetadata({
      fn: () => "x",
      sym: Symbol("x"),
      undef: undefined,
      nan: Number.NaN,
      inf: Number.POSITIVE_INFINITY,
      bigint: BigInt(10),
      date: new Date("2026-03-17T00:00:00.000Z"),
    }) as Record<string, unknown>;

    expect(unsupported).not.toHaveProperty("fn");
    expect(unsupported).not.toHaveProperty("sym");
    expect(unsupported).not.toHaveProperty("undef");
    expect(unsupported).not.toHaveProperty("nan");
    expect(unsupported).not.toHaveProperty("inf");
    expect(unsupported.bigint).toBe("10");
    expect(unsupported.date).toBe("2026-03-17T00:00:00.000Z");
  });

  it("query uses controlled filters and pagination bounds", async () => {
    const { AuditLog } = await import("../modules/audit/audit-log.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");

    const execFind = vi.fn().mockResolvedValue([]);
    const limit = vi.fn().mockReturnValue({ lean: () => ({ exec: execFind }) });
    const skip = vi.fn().mockReturnValue({ limit });
    const sort = vi.fn().mockReturnValue({ skip });
    vi.spyOn(AuditLog, "find").mockReturnValue({ sort } as never);
    vi.spyOn(AuditLog, "countDocuments").mockReturnValue({ exec: vi.fn().mockResolvedValue(0) } as never);

    const result = await auditLogService.query({ action: "AUTH_LOGIN_SUCCESS", page: 0, limit: 999 });

    expect(AuditLog.find).toHaveBeenCalledWith({ action: "AUTH_LOGIN_SUCCESS" });
    expect(skip).toHaveBeenCalledWith(0); // page clamped to 1
    expect(limit).toHaveBeenCalledWith(100); // limit clamped
    expect(result.meta.page).toBe(1);
    expect(result.meta.limit).toBe(100);
  });

  it("model remains append-only (update/delete operations are rejected)", async () => {
    const { AuditLog } = await import("../modules/audit/audit-log.model");
    await expect(AuditLog.updateOne({ action: "x" }, { $set: { action: "y" } }).exec()).rejects.toThrow(
      /append-only/i,
    );
  });
});
