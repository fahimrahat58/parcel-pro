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

describe("BranchService (P3-H.1)", () => {
  it("creates a branch and returns safe readback", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");
    const id = new Types.ObjectId();

    vi.spyOn(Branch, "create").mockResolvedValue({ _id: id } as never);
    const findSpy = vi.spyOn(branchService, "findById").mockResolvedValue({
      _id: id,
      name: "Dhaka Mirpur",
      code: "DHK-MIR-01",
      address: "Mirpur",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);

    const result = await branchService.create({ name: "Dhaka Mirpur", code: "DHK-MIR-01", address: "Mirpur" } as never);
    expect((Branch.create as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toMatchObject({ code: "DHK-MIR-01" });
    expect(findSpy).toHaveBeenCalledWith(id);
    expect(result.code).toBe("DHK-MIR-01");
  });

  it("maps duplicate code on create to 409 BRANCH_CODE_CONFLICT", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");

    vi.spyOn(Branch, "create").mockRejectedValue({ code: 11000 });

    await expect(
      branchService.create({ name: "A", code: "DHK", address: "Addr" } as never),
    ).rejects.toMatchObject({ statusCode: 409, code: "BRANCH_CODE_CONFLICT" });
  });

  it("findById uses safe projection and returns null when missing", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");

    const exec = vi.fn().mockResolvedValue(null);
    const lean = vi.fn().mockReturnValue({ exec });
    const select = vi.fn().mockReturnValue({ lean });
    vi.spyOn(Branch, "findById").mockReturnValue({ select } as never);

    const res = await branchService.findById(new Types.ObjectId().toString());
    expect(res).toBeNull();
    expect(select).toHaveBeenCalledWith(expect.stringContaining("code"));
    expect(select).toHaveBeenCalledWith(expect.not.stringContaining("passwordHash"));
  });

  it("lists branches with filters and pagination metadata", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");

    const execFind = vi.fn().mockResolvedValue([{ _id: new Types.ObjectId(), code: "A" }]);
    const lean = vi.fn().mockReturnValue({ exec: execFind });
    const limit = vi.fn().mockReturnValue({ lean });
    const skip = vi.fn().mockReturnValue({ limit });
    const sort = vi.fn().mockReturnValue({ skip });
    const select = vi.fn().mockReturnValue({ sort });
    const findSpy = vi.spyOn(Branch, "find").mockReturnValue({ select } as never);
    vi.spyOn(Branch, "countDocuments").mockReturnValue({ exec: vi.fn().mockResolvedValue(1) } as never);

    const result = await branchService.list(
      { isActive: true, district: "Dhaka", search: "DHK" },
      { page: 2, limit: 10, sortBy: "code", sortOrder: "asc" },
    );

    expect(findSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        isActive: true,
        district: "Dhaka",
      }),
    );
    const filterArg = (findSpy.mock.calls as unknown[][])[0]?.[0] as { $or?: unknown[] } | undefined;
    expect(Array.isArray(filterArg?.$or)).toBe(true);
    expect(skip).toHaveBeenCalledWith(10);
    expect(limit).toHaveBeenCalledWith(10);
    expect(result.meta).toMatchObject({ page: 2, limit: 10, total: 1, totalPages: 1, sortBy: "code", sortOrder: "asc" });
  });

  it("updates branch and throws BRANCH_NOT_FOUND when missing", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");

    const exec = vi.fn().mockResolvedValue(null);
    const lean = vi.fn().mockReturnValue({ exec });
    const select = vi.fn().mockReturnValue({ lean });
    vi.spyOn(Branch, "findByIdAndUpdate").mockReturnValue({ select } as never);

    await expect(branchService.update(new Types.ObjectId().toString(), { name: "X" } as never)).rejects.toMatchObject({
      statusCode: 404,
      code: "BRANCH_NOT_FOUND",
    });
  });

  it("maps duplicate code on update to 409", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");

    const exec = vi.fn().mockRejectedValue({ code: 11000 });
    const lean = vi.fn().mockReturnValue({ exec });
    const select = vi.fn().mockReturnValue({ lean });
    vi.spyOn(Branch, "findByIdAndUpdate").mockReturnValue({ select } as never);

    await expect(branchService.update(new Types.ObjectId().toString(), { code: "DUP" } as never)).rejects.toMatchObject({
      statusCode: 409,
      code: "BRANCH_CODE_CONFLICT",
    });
  });

  it("activates/deactivates branch via setStatus", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");
    const id = new Types.ObjectId();

    const exec = vi.fn().mockResolvedValue({ _id: id, code: "X", isActive: false });
    const lean = vi.fn().mockReturnValue({ exec });
    const select = vi.fn().mockReturnValue({ lean });
    const spy = vi.spyOn(Branch, "findByIdAndUpdate").mockReturnValue({ select } as never);

    const res = await branchService.setStatus(id.toString(), false);
    expect(spy).toHaveBeenCalled();
    const updateArg = spy.mock.calls[0]?.[1] as { $set: { isActive: boolean } };
    expect(updateArg.$set.isActive).toBe(false);
    expect(res.isActive).toBe(false);
  });

  it("setStatus throws BRANCH_NOT_FOUND when missing", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");

    const exec = vi.fn().mockResolvedValue(null);
    const lean = vi.fn().mockReturnValue({ exec });
    const select = vi.fn().mockReturnValue({ lean });
    vi.spyOn(Branch, "findByIdAndUpdate").mockReturnValue({ select } as never);

    await expect(branchService.setStatus(new Types.ObjectId().toString(), true)).rejects.toMatchObject({
      statusCode: 404,
      code: "BRANCH_NOT_FOUND",
    });
  });


  it("assertActiveBranchForOperatorAuth returns active branch and passes session", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");
    const id = new Types.ObjectId();
    const session = { id: "tx" } as never;

    const exec = vi.fn().mockResolvedValue({ _id: id, code: "DHK", isActive: true });
    const lean = vi.fn().mockReturnValue({ exec });
    const sessionFn = vi.fn().mockReturnThis();
    const select = vi.fn().mockReturnValue({ session: sessionFn, lean });
    const spy = vi.spyOn(Branch, "findById").mockReturnValue({ select } as never);

    const res = await branchService.assertActiveBranchForOperatorAuth(id.toString(), { session });
    expect(spy).toHaveBeenCalled();
    expect(select).toHaveBeenCalledWith(expect.stringContaining("code"));
    expect(sessionFn).toHaveBeenCalledWith(session);
    expect(res.isActive).toBe(true);
  });

  it("assertActiveBranchForOperatorAuth maps invalid id to OPERATOR_BRANCH_INVALID", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    await expect(branchService.assertActiveBranchForOperatorAuth("not-an-id")).rejects.toMatchObject({
      statusCode: 403,
      code: "OPERATOR_BRANCH_INVALID",
    });
  });

  it("assertActiveBranchForOperatorAuth maps missing branch to OPERATOR_BRANCH_INVALID", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");

    const exec = vi.fn().mockResolvedValue(null);
    const lean = vi.fn().mockReturnValue({ exec });
    const sessionFn = vi.fn().mockReturnValue({ lean });
    const select = vi.fn().mockReturnValue({ lean, session: sessionFn });
    vi.spyOn(Branch, "findById").mockReturnValue({ select } as never);

    await expect(branchService.assertActiveBranchForOperatorAuth(new Types.ObjectId().toString())).rejects.toMatchObject({
      statusCode: 403,
      code: "OPERATOR_BRANCH_INVALID",
    });
  });

  it("assertActiveBranchForOperatorAuth maps inactive branch to OPERATOR_BRANCH_INACTIVE", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");
    const id = new Types.ObjectId();

    const exec = vi.fn().mockResolvedValue({ _id: id, code: "DHK", isActive: false });
    const lean = vi.fn().mockReturnValue({ exec });
    const sessionFn = vi.fn().mockReturnValue({ lean });
    const select = vi.fn().mockReturnValue({ lean, session: sessionFn });
    vi.spyOn(Branch, "findById").mockReturnValue({ select } as never);

    await expect(branchService.assertActiveBranchForOperatorAuth(id.toString())).rejects.toMatchObject({
      statusCode: 403,
      code: "OPERATOR_BRANCH_INACTIVE",
    });
  });

  it("assertActiveBranchForOperatorAuth maps DB/lookup failure to OPERATOR_BRANCH_VALIDATION_UNAVAILABLE (fail closed)", async () => {
    const { Branch } = await import("../modules/branches/branch.model");
    const { branchService } = await import("../modules/branches/branch.service");

    vi.spyOn(Branch, "findById").mockImplementation(() => {
      throw new Error("db down");
    });

    await expect(branchService.assertActiveBranchForOperatorAuth(new Types.ObjectId().toString())).rejects.toMatchObject({
      statusCode: 403,
      code: "OPERATOR_BRANCH_VALIDATION_UNAVAILABLE",
    });
  });
});
