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

const mockTx = () => {
  vi.doMock("../utils/mongo-transaction", () => ({
    runInTransaction: async (fn: (s: unknown) => Promise<unknown>) => fn({}),
    assertTransactionsSupported: async () => undefined,
  }));
};

beforeAll(() => setBaseEnv());
beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  setBaseEnv();
});

describe("UserService updateAccountStatus (P3-C remediation)", () => {
  it("protects last active admin (transactional path)", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { userService } = await import("../modules/users/user.service");
    const id = new Types.ObjectId();

    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({
      exec: vi.fn().mockResolvedValue({ key: "lock", version: 1 }),
    } as never);
    vi.spyOn(SystemLock, "findOne").mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }),
        }),
      }),
    } as never);
    vi.spyOn(User, "findById").mockReturnValue({
      session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: id, role: "admin", status: "active" }) }),
    } as never);
    vi.spyOn(User, "countDocuments").mockReturnValue({
      session: vi.fn().mockReturnValue(0),
    } as never);
    const updateSpy = vi.spyOn(User, "findByIdAndUpdate");

    await expect(userService.updateAccountStatus(id, "suspended")).rejects.toMatchObject({
      code: "LAST_ACTIVE_ADMIN",
      statusCode: 409,
    });
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("bumps tokenVersion for security-sensitive status change (transactional path)", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const { userService } = await import("../modules/users/user.service");
    const id = new Types.ObjectId();

    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({
      exec: vi.fn().mockResolvedValue({ key: "lock", version: 1 }),
    } as never);
    vi.spyOn(SystemLock, "findOne").mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }),
        }),
      }),
    } as never);
    vi.spyOn(User, "findById").mockReturnValue({
      session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: id, role: "customer", status: "active" }) }),
    } as never);
    vi.spyOn(User, "findByIdAndUpdate").mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({ _id: id, role: "customer", status: "suspended", tokenVersion: 1 }),
        }),
      }),
    } as never);
    vi.spyOn(SessionFamily, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);
    vi.spyOn(AuthSession, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);
    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);

    await userService.updateAccountStatus(id, "suspended");

    const updateArg = (User.findByIdAndUpdate as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as {
      $inc?: { tokenVersion?: number };
      $set?: Record<string, unknown>;
    };
    expect(updateArg.$inc?.tokenVersion).toBe(1);
    expect(updateArg.$set?.status).toBe("suspended");
  });

  it("fails safely when transactions are unavailable (no partial update)", async () => {
    vi.doMock("../utils/mongo-transaction", () => ({
      runInTransaction: async () => {
        const err = new Error("MongoDB transactions are required but not supported by the current deployment. Use a replica set or mongos.");
        (err as { code?: string }).code = "MONGODB_TRANSACTIONS_REQUIRED";
        throw err;
      },
      assertTransactionsSupported: async () => undefined,
    }));
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");
    const id = new Types.ObjectId();
    const updateSpy = vi.spyOn(User, "findByIdAndUpdate");

    await expect(userService.updateAccountStatus(id, "suspended")).rejects.toMatchObject({
      code: "MONGODB_TRANSACTIONS_REQUIRED",
    });
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
