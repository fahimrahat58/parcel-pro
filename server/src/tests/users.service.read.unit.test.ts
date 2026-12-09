import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";

vi.mock("../modules/users/user.model", () => {
  const User = {
    find: vi.fn(),
    countDocuments: vi.fn(),
    findById: vi.fn(),
  };
  return { User };
});

import { User } from "../modules/users/user.model";
import { userService } from "../modules/users/user.service";

type MockChain = {
  select: ReturnType<typeof vi.fn>;
  session: ReturnType<typeof vi.fn>;
  sort: ReturnType<typeof vi.fn>;
  skip: ReturnType<typeof vi.fn>;
  limit: ReturnType<typeof vi.fn>;
  lean: ReturnType<typeof vi.fn>;
  exec: ReturnType<typeof vi.fn>;
};

const oid = (s: string) => new Types.ObjectId(s);
const makeLeanChain = (value: unknown): MockChain => {
  const chain = {} as MockChain;
  chain.select = vi.fn(() => chain);
  chain.session = vi.fn(() => chain);
  chain.sort = vi.fn(() => chain);
  chain.skip = vi.fn(() => chain);
  chain.limit = vi.fn(() => chain);
  chain.lean = vi.fn(() => chain);
  chain.exec = vi.fn(async () => value);
  return chain;
};

describe("userService admin read (P3-H.3.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("listAdminUsers applies filters, escaped search, explicit sort + deterministic _id, pagination, and returns meta", async () => {
    const items = [{ _id: oid("65f1f2f3f4f5f6f7f8f9f0a1"), name: "A" }];
    const findChain = makeLeanChain(items);
    vi.mocked(User.find).mockReturnValue(findChain as never);
    vi.mocked(User.countDocuments).mockReturnValue({ exec: vi.fn(async () => 21) } as never);

    const res = await userService.listAdminUsers(
      { role: "operator", status: "active", branchId: "65f1f2f3f4f5f6f7f8f9f0b2", search: "a+b.c?" },
      { page: 2, limit: 10, sortBy: "email", sortOrder: "asc" },
    );

    expect(User.find).toHaveBeenCalledTimes(1);
    const calls = vi.mocked(User.find).mock.calls as unknown as Array<[Record<string, unknown>]>;
    const query = calls[0]![0];
    expect(query.role).toBe("operator");
    expect(query.status).toBe("active");
    expect(String(query.branchId)).toBe("65f1f2f3f4f5f6f7f8f9f0b2");
    const or = query.$or as Array<Record<string, RegExp>>;
    expect(or).toHaveLength(3);
    const first = or[0]!;
    const nameRegex = first["name"]!;
    expect(nameRegex.source).toContain("a\\+b\\.c\\?");
    expect(or.map((x) => Object.keys(x)[0])).toEqual(["name", "email", "phone"]);

    expect(findChain.select).toHaveBeenCalledWith(expect.stringContaining("_id name email"));
    expect(findChain.select).toHaveBeenCalledWith(expect.not.stringContaining("passwordHash"));
    expect(findChain.sort).toHaveBeenCalledWith({ email: 1, _id: 1 });
    expect(findChain.skip).toHaveBeenCalledWith(10);
    expect(findChain.limit).toHaveBeenCalledWith(10);
    expect(User.countDocuments).toHaveBeenCalledWith(query);

    expect(res).toEqual({
      items,
      meta: { page: 2, limit: 10, total: 21, pages: 3, sortBy: "email", sortOrder: "asc" },
    });
  });

  it("listAdminUsers returns empty items with correct meta pages>=1", async () => {
    const findChain = makeLeanChain([]);
    vi.mocked(User.find).mockReturnValue(findChain as never);
    vi.mocked(User.countDocuments).mockReturnValue({ exec: vi.fn(async () => 0) } as never);

    const res = await userService.listAdminUsers({}, { page: 1, limit: 20, sortBy: "createdAt", sortOrder: "desc" });
    expect(res.items).toEqual([]);
    expect(res.meta).toMatchObject({ page: 1, limit: 20, total: 0, pages: 1 });
    expect(findChain.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
  });

  it("listAdminUsers rejects invalid branchId before query", async () => {
    await expect(
      userService.listAdminUsers({ branchId: "bad" }, { page: 1, limit: 20, sortBy: "createdAt", sortOrder: "desc" }),
    ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_ID" });
    expect(User.find).not.toHaveBeenCalled();
  });

  it("getAdminUserById returns safe user and throws standard not-found", async () => {
    const findByIdChain = makeLeanChain({ _id: oid("65f1f2f3f4f5f6f7f8f9f0a1"), name: "X" });
    vi.mocked(User.findById).mockReturnValue(findByIdChain as never);

    const found = await userService.getAdminUserById("65f1f2f3f4f5f6f7f8f9f0a1");
    expect(found).toMatchObject({ name: "X" });
    expect(User.findById).toHaveBeenCalled();
    expect(findByIdChain.select).toHaveBeenCalledWith(expect.stringContaining("name email"));

    vi.mocked(User.findById).mockReturnValue(makeLeanChain(null) as never);
    await expect(userService.getAdminUserById("65f1f2f3f4f5f6f7f8f9f0a2")).rejects.toMatchObject({
      statusCode: 404,
      code: "USER_NOT_FOUND",
    });
  });
});
