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

describe("UserService admin management foundation (P3-H.3.1)", () => {
  it("creates an operator with an active branch and emits sanitized audit", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");
    const { branchService } = await import("../modules/branches/branch.service");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const passwordUtils = await import("../utils/password");

    const branchId = new Types.ObjectId();
    const actorId = new Types.ObjectId();
    const createdId = new Types.ObjectId();

    const branchSpy = vi.spyOn(branchService, "assertActiveBranchForOperatorAuth").mockResolvedValue({ _id: branchId, isActive: true } as never);
    vi.spyOn(passwordUtils, "hashPassword").mockResolvedValue("argon2-hashed" as never);
    const createSpy = vi.spyOn(User, "create").mockResolvedValue([{ _id: createdId }] as never);
    vi.spyOn(User, "findById").mockReturnValue({
      select: vi.fn().mockReturnValue({
        session: vi.fn().mockReturnValue({
          lean: vi.fn().mockReturnValue({
            exec: vi.fn().mockResolvedValue({
              _id: createdId,
              name: "Operator One",
              email: "op@example.com",
              role: "operator",
              status: "active",
              branchId,
              authProviders: ["local"],
              isEmailVerified: false,
              mustChangePassword: true,
              createdAt: new Date(),
              updatedAt: new Date(),
              tokenVersion: 0,
            }),
          }),
        }),
      }),
    } as never);
    const auditSpy = vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);

    const result = await userService.createAdminManagedUser({
      name: "  Operator One  ",
      email: "  OP@EXAMPLE.COM  ",
      role: "operator",
      branchId: branchId.toString(),
      password: "StrongPass123!",
      actorUserId: actorId,
      actorRole: "admin",
    });

    expect(branchSpy).toHaveBeenCalled();
    expect(createSpy).toHaveBeenCalledTimes(1);
    const createArg = (createSpy.mock.calls[0]?.[0] as unknown[])[0] as Record<string, unknown>;
    expect(createArg.role).toBe("operator");
    expect(createArg.status).toBe("active");
    expect(createArg.email).toBe("op@example.com");
    expect(createArg.passwordHash).toBe("argon2-hashed");
    expect(createArg).not.toHaveProperty("password");
    expect(String(createArg.branchId)).toBe(branchId.toString());

    expect(result.role).toBe("operator");
    expect((result as unknown as Record<string, unknown>).passwordHash).toBeUndefined();

    expect(auditSpy).toHaveBeenCalledTimes(1);
    const auditArg = auditSpy.mock.calls[0]?.[0] as unknown as { action?: string; entityType?: string; [k: string]: unknown };
    expect(auditArg.action).toBe("user.created");
    expect(auditArg.entityType).toBe("user");
    expect(JSON.stringify(auditArg)).not.toContain("StrongPass123!");
    expect(JSON.stringify(auditArg)).not.toContain("argon2-hashed");
  });

  it("creates an admin without branch", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");
    const { branchService } = await import("../modules/branches/branch.service");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const passwordUtils = await import("../utils/password");

    const createdId = new Types.ObjectId();
    const branchSpy = vi.spyOn(branchService, "assertActiveBranchForOperatorAuth").mockResolvedValue({} as never);
    vi.spyOn(passwordUtils, "hashPassword").mockResolvedValue("argon2-hashed" as never);
    vi.spyOn(User, "create").mockResolvedValue([{ _id: createdId }] as never);
    vi.spyOn(User, "findById").mockReturnValue({
      select: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({
        _id: createdId, name: "Admin", email: "admin@example.com", role: "admin", status: "active", authProviders: ["local"], isEmailVerified: false, mustChangePassword: true, createdAt: new Date(), updatedAt: new Date(), tokenVersion: 0,
      }) }) }) }),
    } as never);
    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);

    const result = await userService.createAdminManagedUser({
      name: "Admin",
      email: "admin@example.com",
      role: "admin",
      password: "StrongPass123!",
      actorUserId: new Types.ObjectId(),
      actorRole: "admin",
    });

    expect(branchSpy).not.toHaveBeenCalled();
    expect(result.role).toBe("admin");
    expect((result as unknown as Record<string, unknown>).branchId).toBeUndefined();
  });

  it("rejects operator creation when branch is missing/inactive (fail closed)", async () => {
    mockTx();
    const { userService } = await import("../modules/users/user.service");
    const { branchService } = await import("../modules/branches/branch.service");
    const passwordUtils = await import("../utils/password");
    const { AppError } = await import("../errors/AppError");

    vi.spyOn(passwordUtils, "hashPassword").mockResolvedValue("argon2-hashed" as never);
    vi.spyOn(branchService, "assertActiveBranchForOperatorAuth").mockRejectedValue(
      new AppError("Operator branch is inactive", 403, { code: "OPERATOR_BRANCH_INACTIVE" }) as never,
    );

    await expect(
      userService.createAdminManagedUser({
        name: "Op",
        email: "op@example.com",
        role: "operator",
        branchId: new Types.ObjectId().toString(),
        password: "StrongPass123!",
        actorUserId: new Types.ObjectId(),
        actorRole: "admin",
      }),
    ).rejects.toMatchObject({ code: "OPERATOR_BRANCH_INACTIVE" });
  });

  it("maps duplicate email on admin-managed create to EMAIL_ALREADY_EXISTS", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");
    const passwordUtils = await import("../utils/password");
    const { auditLogService } = await import("../modules/audit/audit-log.service");

    vi.spyOn(passwordUtils, "hashPassword").mockResolvedValue("argon2-hashed" as never);
    vi.spyOn(User, "create").mockRejectedValue({ code: 11000 } as never);
    const auditSpy = vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);

    await expect(
      userService.createAdminManagedUser({
        name: "Admin",
        email: "admin@example.com",
        role: "admin",
        password: "StrongPass123!",
        actorUserId: new Types.ObjectId(),
        actorRole: "admin",
      }),
    ).rejects.toMatchObject({ code: "EMAIL_ALREADY_EXISTS", statusCode: 409 });
    expect(auditSpy).not.toHaveBeenCalled();
  });

  it("assigns operator branch, bumps tokenVersion, revokes sessions, and audits", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { branchService } = await import("../modules/branches/branch.service");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const { userService } = await import("../modules/users/user.service");

    const userId = new Types.ObjectId();
    const oldBranch = new Types.ObjectId();
    const newBranch = new Types.ObjectId();

    vi.spyOn(SystemLock, "findOne").mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }) }) }) } as never);
    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ key: "k", version: 1 }) } as never);
    vi.spyOn(branchService, "assertActiveBranchForOperatorAuth").mockResolvedValue({ _id: newBranch, isActive: true } as never);

    const save = vi.fn().mockResolvedValue(undefined);
    const existingDoc = { _id: userId, role: "operator", status: "active", branchId: oldBranch, tokenVersion: 2, save, updatedBy: undefined };
    vi.spyOn(User, "findById").mockReturnValueOnce({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(existingDoc) }) } as never)
      .mockReturnValueOnce({ select: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: userId, role: "operator", status: "active", branchId: newBranch, authProviders: ["local"], isEmailVerified: false, mustChangePassword: false, createdAt: new Date(), updatedAt: new Date(), tokenVersion: 3 }) }) }) }) } as never);

    const famSpy = vi.spyOn(SessionFamily, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({ modifiedCount: 1 }) } as never);
    const sessSpy = vi.spyOn(AuthSession, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({ modifiedCount: 2 }) } as never);
    const auditSpy = vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);

    const result = await userService.assignOperatorBranch({
      userId,
      branchId: newBranch.toString(),
      actorUserId: new Types.ObjectId(),
      actorRole: "admin",
    });

    expect(save).toHaveBeenCalled();
    expect(existingDoc.tokenVersion).toBe(3);
    expect(String(existingDoc.branchId)).toBe(newBranch.toString());
    expect(famSpy).toHaveBeenCalled();
    expect(sessSpy).toHaveBeenCalled();
    expect(auditSpy).toHaveBeenCalledTimes(1);
    const auditArg = auditSpy.mock.calls[0]?.[0] as { metadata?: Record<string, unknown>; action?: string };
    expect(auditArg.action).toBe("user.branch_assigned");
    expect(auditArg.metadata?.previousBranchId).toBe(oldBranch.toString());
    expect(auditArg.metadata?.newBranchId).toBe(newBranch.toString());
    expect(result.tokenVersion).toBe(3);
  });

  it("does not revoke sessions for no-op same-branch assignment", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { branchService } = await import("../modules/branches/branch.service");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const { userService } = await import("../modules/users/user.service");

    const userId = new Types.ObjectId();
    const branchId = new Types.ObjectId();

    vi.spyOn(SystemLock, "findOne").mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }) }) }) } as never);
    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ key: "k", version: 1 }) } as never);
    vi.spyOn(branchService, "assertActiveBranchForOperatorAuth").mockResolvedValue({ _id: branchId, isActive: true } as never);

    const existingDoc = { _id: userId, role: "operator", status: "active", branchId, tokenVersion: 2, save: vi.fn() };
    vi.spyOn(User, "findById").mockReturnValueOnce({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(existingDoc) }) } as never)
      .mockReturnValueOnce({ select: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: userId, role: "operator", status: "active", branchId, authProviders: ["local"], isEmailVerified: false, mustChangePassword: false, createdAt: new Date(), updatedAt: new Date(), tokenVersion: 2 }) }) }) }) } as never);

    const famSpy = vi.spyOn(SessionFamily, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);
    const sessSpy = vi.spyOn(AuthSession, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);
    const auditSpy = vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);

    await userService.assignOperatorBranch({ userId, branchId: branchId.toString(), actorUserId: new Types.ObjectId(), actorRole: "admin" });

    expect(famSpy).not.toHaveBeenCalled();
    expect(sessSpy).not.toHaveBeenCalled();
    expect(auditSpy).not.toHaveBeenCalled();
    expect(existingDoc.save).not.toHaveBeenCalled();
  });

  it("rejects branch assignment for non-operator targets", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { userService } = await import("../modules/users/user.service");

    const userId = new Types.ObjectId();
    vi.spyOn(SystemLock, "findOne").mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }) }) }) } as never);
    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ key: "k", version: 1 }) } as never);
    vi.spyOn(User, "findById").mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: userId, role: "admin", status: "active" }) }) } as never);

    await expect(
      userService.assignOperatorBranch({ userId, branchId: new Types.ObjectId().toString(), actorUserId: new Types.ObjectId(), actorRole: "admin" }),
    ).rejects.toMatchObject({ code: "BRANCH_ASSIGNMENT_ROLE_INVALID", statusCode: 409 });
  });

  it("rejects branch assignment when user does not exist", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { userService } = await import("../modules/users/user.service");

    vi.spyOn(SystemLock, "findOne").mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }) }) }) } as never);
    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ key: "k", version: 1 }) } as never);
    vi.spyOn(User, "findById").mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(null) }) } as never);

    await expect(
      userService.assignOperatorBranch({ userId: new Types.ObjectId(), branchId: new Types.ObjectId().toString(), actorUserId: new Types.ObjectId(), actorRole: "admin" }),
    ).rejects.toMatchObject({ code: "USER_NOT_FOUND", statusCode: 404 });
  });

  it("rejects operator reactivation when branch is missing", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { userService } = await import("../modules/users/user.service");

    const userId = new Types.ObjectId();
    vi.spyOn(SystemLock, "findOne").mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }) }) }) } as never);
    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ key: "k", version: 1 }) } as never);
    vi.spyOn(User, "findById").mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: userId, role: "operator", status: "suspended", branchId: undefined }) }) } as never);
    const updateSpy = vi.spyOn(User, "findByIdAndUpdate");

    await expect(userService.updateAccountStatus(userId, "active")).rejects.toMatchObject({ code: "OPERATOR_BRANCH_REQUIRED" });
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("rejects operator reactivation when assigned branch is inactive", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { branchService } = await import("../modules/branches/branch.service");
    const { userService } = await import("../modules/users/user.service");
    const { AppError } = await import("../errors/AppError");

    const userId = new Types.ObjectId();
    const branchId = new Types.ObjectId();
    vi.spyOn(SystemLock, "findOne").mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }) }) }) } as never);
    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ key: "k", version: 1 }) } as never);
    vi.spyOn(User, "findById").mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: userId, role: "operator", status: "suspended", branchId }) }) } as never);
    vi.spyOn(branchService, "assertActiveBranchForOperatorAuth").mockRejectedValue(new AppError("Operator branch is inactive", 403, { code: "OPERATOR_BRANCH_INACTIVE" }) as never);
    const updateSpy = vi.spyOn(User, "findByIdAndUpdate");

    await expect(userService.updateAccountStatus(userId, "active")).rejects.toMatchObject({ code: "OPERATOR_BRANCH_INACTIVE" });
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("allows operator reactivation when assigned branch is active", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { branchService } = await import("../modules/branches/branch.service");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const { userService } = await import("../modules/users/user.service");

    const userId = new Types.ObjectId();
    const branchId = new Types.ObjectId();
    vi.spyOn(SystemLock, "findOne").mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }) }) }) } as never);
    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ key: "k", version: 1 }) } as never);
    vi.spyOn(User, "findById").mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: userId, role: "operator", status: "suspended", branchId }) }) } as never);
    const branchSpy = vi.spyOn(branchService, "assertActiveBranchForOperatorAuth").mockResolvedValue({ _id: branchId, isActive: true } as never);
    const famSpy = vi.spyOn(SessionFamily, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);
    const sessSpy = vi.spyOn(AuthSession, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);
    const auditSpy = vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    vi.spyOn(User, "findByIdAndUpdate").mockReturnValue({
      select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: userId, role: "operator", status: "active", branchId, authProviders: ["local"], isEmailVerified: false, mustChangePassword: false, createdAt: new Date(), updatedAt: new Date(), tokenVersion: 2 }) }) }),
    } as never);

    const result = await userService.updateAccountStatus(userId, "active", { actorUserId: new Types.ObjectId(), actorRole: "admin" });

    expect(branchSpy).toHaveBeenCalled();
    expect(result.status).toBe("active");
    // Reactivation must not revoke existing sessions/families.
    expect(famSpy).not.toHaveBeenCalled();
    expect(sessSpy).not.toHaveBeenCalled();
    // Status changed should be audited.
    expect(auditSpy).toHaveBeenCalledTimes(1);
    const auditArg = auditSpy.mock.calls[0]?.[0] as { action?: string; metadata?: Record<string, unknown> };
    expect(auditArg.action).toBe("user.status_changed");
    expect(auditArg.metadata?.previousStatus).toBe("suspended");
    expect(auditArg.metadata?.newStatus).toBe("active");
    expect(auditArg.metadata?.tokenVersionIncremented).toBe(false);
  });

  it("allows admin deactivation when another active admin exists (not last)", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { SystemLock } = await import("../modules/system/system-lock.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { auditLogService } = await import("../modules/audit/audit-log.service");
    const { userService } = await import("../modules/users/user.service");

    const userId = new Types.ObjectId();
    vi.spyOn(SystemLock, "findOne").mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: "x" }) }) }) }) } as never);
    vi.spyOn(SystemLock, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ key: "k", version: 1 }) } as never);
    vi.spyOn(User, "findById").mockReturnValue({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: userId, role: "admin", status: "active" }) }) } as never);
    vi.spyOn(User, "countDocuments").mockReturnValue({ session: vi.fn().mockReturnValue(1) } as never);
    vi.spyOn(SessionFamily, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);
    vi.spyOn(AuthSession, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);
    vi.spyOn(auditLogService, "create").mockResolvedValue({} as never);
    vi.spyOn(User, "findByIdAndUpdate").mockReturnValue({
      select: vi.fn().mockReturnValue({ lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: userId, role: "admin", status: "deactivated", authProviders: ["local"], isEmailVerified: false, mustChangePassword: false, createdAt: new Date(), updatedAt: new Date(), tokenVersion: 2 }) }) }),
    } as never);

    const result = await userService.updateAccountStatus(userId, "deactivated");
    expect(result.status).toBe("deactivated");
  });

  it("updateOwnProfile updates only allowed fields for active customer and clears nullable fields", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");
    const userId = new Types.ObjectId();
    const updated = { _id: userId, name: "New Name", email: "c@example.com", role: "customer", status: "active", authProviders: ["local"], isEmailVerified: true, mustChangePassword: false, createdAt: new Date(), updatedAt: new Date(), tokenVersion: 0 };
    const exec = vi.fn().mockResolvedValue(updated);
    const lean = vi.fn().mockReturnValue({ exec });
    const select = vi.fn().mockReturnValue({ lean });
    const spy = vi.spyOn(User, "findOneAndUpdate").mockReturnValue({ select } as never);

    const res = await userService.updateOwnProfile(userId, { name: "New Name", phone: "  +8801700000000  ", profileImageUrl: null });
    expect(spy).toHaveBeenCalled();
    const filter = spy.mock.calls[0]?.[0] as Record<string, unknown>;
    const update = spy.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(String(filter._id)).toBe(String(userId));
    expect(filter.role).toBe("customer");
    expect(filter.status).toBe("active");
    expect(update.$set).toMatchObject({ name: "New Name", phone: "+8801700000000" });
    expect(update.$unset).toMatchObject({ profileImageUrl: 1 });
    // No privileged fields can be set through this path.
    expect(JSON.stringify(update)).not.toContain("role");
    expect(JSON.stringify(update)).not.toContain("status");
    expect(JSON.stringify(update)).not.toContain("branchId");
    expect(JSON.stringify(update)).not.toContain("passwordHash");
    expect(JSON.stringify(update)).not.toContain("tokenVersion");
    expect((res as unknown as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it("updateOwnProfile rejects missing/non-active/non-customer by returning not found", async () => {
    mockTx();
    const { User } = await import("../modules/users/user.model");
    const { userService } = await import("../modules/users/user.service");
    const exec = vi.fn().mockResolvedValue(null);
    const lean = vi.fn().mockReturnValue({ exec });
    const select = vi.fn().mockReturnValue({ lean });
    vi.spyOn(User, "findOneAndUpdate").mockReturnValue({ select } as never);
    await expect(userService.updateOwnProfile(new Types.ObjectId(), { name: "X" }))
      .rejects.toMatchObject({ statusCode: 404, code: "USER_NOT_FOUND" });
  });

});
