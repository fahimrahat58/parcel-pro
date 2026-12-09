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

describe("UserService (P3-C)", () => {
  it("findById uses safe projection and normalized object id", async () => {
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");

    const exec = vi.fn().mockResolvedValue({ _id: new Types.ObjectId(), email: "a@b.com" });
    const lean = vi.fn().mockReturnValue({ exec });
    const session = vi.fn().mockReturnValue({ lean });
    const select = vi.fn().mockReturnValue({ session });
    const findById = vi.spyOn(User, "findById").mockReturnValue({ select } as never);

    const id = new Types.ObjectId().toString();
    await userService.findById(id);

    expect(findById).toHaveBeenCalledTimes(1);
    const projection = select.mock.calls[0]?.[0] as string;
    expect(projection).toContain("email");
    expect(projection).toContain("role");
    expect(projection).not.toContain("passwordHash");
    expect(projection).not.toContain("google.googleId");
  });

  it("findByNormalizedEmail normalizes email before query", async () => {
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");

    const exec = vi.fn().mockResolvedValue(null);
    const lean = vi.fn().mockReturnValue({ exec });
    const session = vi.fn().mockReturnValue({ lean });
    const select = vi.fn().mockReturnValue({ session });
    const findOne = vi.spyOn(User, "findOne").mockReturnValue({ select } as never);

    await userService.findByNormalizedEmail("  USER@Example.COM  ");

    expect(findOne).toHaveBeenCalledWith({ email: "user@example.com" });
  });

  it("findByEmailForAuth explicitly includes passwordHash/google fields only for auth lookup", async () => {
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");

    const exec = vi.fn().mockResolvedValue(null);
    const lean = vi.fn().mockReturnValue({ exec });
    const select = vi.fn().mockReturnValue({ lean });
    vi.spyOn(User, "findOne").mockReturnValue({ select } as never);

    await userService.findByEmailForAuth("user@example.com");

    const projection = select.mock.calls[0]?.[0] as string;
    expect(projection).toContain("passwordHash");
    expect(projection).toContain("google.googleId");
  });

  it("createCustomerUser forces customer role and active status (no privilege escalation)", async () => {
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");

    const createdId = new Types.ObjectId();
    const create = vi.spyOn(User, "create").mockResolvedValue({ _id: createdId } as never);
    vi.spyOn(userService, "findById").mockResolvedValue({
      _id: createdId,
      name: "Test",
      email: "test@example.com",
      role: "customer",
      status: "active",
      authProviders: ["local"],
      isEmailVerified: false,
      mustChangePassword: false,
      failedLoginCount: 0,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);

    const result = await userService.createCustomerUser({
      name: "Test",
      email: "Test@Example.com",
      passwordHash: "argon2-hash",
      authProviders: ["local"],
    });

    expect(create).toHaveBeenCalledTimes(1);
    const payload = create.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload.role).toBe("customer");
    expect(payload.status).toBe("active");
    expect(payload.email).toBe("test@example.com");
    expect(payload).not.toHaveProperty("isAdmin");
    expect(result.role).toBe("customer");
  });

  it("updateAccountStatus protects last active admin from deactivation/suspension", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { userService } = await import("../modules/users/user.service");
    const id = new Types.ObjectId();

    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({
      exec: vi.fn().mockResolvedValue({ key: "admin-status-change", version: 1 }),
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

  it("updateAccountStatus bumps tokenVersion and revokes sessions/families for security-sensitive status changes", async () => {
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
    const fam = vi.spyOn(SessionFamily, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }) } as never);
    const sess = vi.spyOn(AuthSession, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }) } as never);
    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);

    await userService.updateAccountStatus(id, "suspended");

    const updateArg = (User.findByIdAndUpdate as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as {
      $inc?: { tokenVersion?: number };
      $set?: Record<string, unknown>;
    };
    expect(updateArg.$inc?.tokenVersion).toBe(1);
    expect(updateArg.$set?.status).toBe("suspended");
    expect(fam).toHaveBeenCalled();
    expect(sess).toHaveBeenCalled();
  });
});
