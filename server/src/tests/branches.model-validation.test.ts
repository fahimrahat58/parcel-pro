import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

const hasIndex = (
  indexes: Array<[Record<string, 1 | -1>, Record<string, unknown>]>,
  keys: Record<string, 1 | -1>,
  options?: Partial<Record<string, unknown>>,
) => {
  return indexes.some(([idxKeys, idxOptions]) => {
    const keysMatch = JSON.stringify(idxKeys) === JSON.stringify(keys);
    if (!keysMatch) return false;
    if (!options) return true;
    return Object.entries(options).every(([k, v]) => idxOptions[k] === v);
  });
};

describe("Branch model (P3-H.1)", () => {
  it("defines schema fields, defaults, and indexes", async () => {
    const { Branch } = await import("../modules/branches/branch.model");

    expect(Branch.modelName).toBe("Branch");
    expect(Branch.schema.path("name").options.required).toBe(true);
    expect(Branch.schema.path("code").options.required).toBe(true);
    expect(Branch.schema.path("address").options.required).toBe(true);
    expect(Branch.schema.path("isActive").options.default).toBe(true);

    const indexes = Branch.schema.indexes() as Array<[Record<string, 1 | -1>, Record<string, unknown>]>;
    expect(hasIndex(indexes, { code: 1 }, { unique: true })).toBe(true);
    expect(hasIndex(indexes, { isActive: 1, district: 1 })).toBe(true);
    expect(hasIndex(indexes, { createdAt: -1 })).toBe(true);
  });

  it("validates required fields and normalizes code/optional empty strings", async () => {
    const { Branch } = await import("../modules/branches/branch.model");

    const valid = new Branch({
      name: " Dhaka Mirpur ",
      code: " dhk-mir-01 ",
      address: " Mirpur 10 ",
      district: " Dhaka ",
      area: "  ",
      phone: " ",
    });
    await valid.validate();
    expect(valid.name).toBe("Dhaka Mirpur");
    expect(valid.code).toBe("DHK-MIR-01");
    expect(valid.address).toBe("Mirpur 10");
    expect(valid.district).toBe("Dhaka");
    expect(valid.area).toBeUndefined();
    expect(valid.phone).toBeUndefined();
    expect(valid.isActive).toBe(true);

    const missing = new Branch({ name: "X" });
    await expect(missing.validate()).rejects.toMatchObject({ name: "ValidationError" });
  });
});

describe("Branch validation (P3-H.1)", () => {
  it("accepts valid create payload and rejects unknown/protected fields", async () => {
    const { createBranchSchema } = await import("../modules/branches/branch.validation");

    const parsed = createBranchSchema.parse({
      name: "Dhaka Mirpur Branch",
      code: "dhk-mir-01",
      address: "Mirpur 10, Dhaka",
      district: "Dhaka",
      phone: "+8801700000000",
    });
    expect(parsed.code).toBe("DHK-MIR-01");

    expect(() =>
      createBranchSchema.parse({
        name: "X",
        code: "DHK",
        address: "Addr",
        role: "admin",
      }),
    ).toThrow();
  });

  it("validates ids, update payloads, list filters, and status payloads", async () => {
    const {
      branchIdParamsSchema,
      updateBranchSchema,
      updateBranchStatusSchema,
      listBranchesQuerySchema,
    } = await import("../modules/branches/branch.validation");

    expect(() => branchIdParamsSchema.parse({ id: "not-an-id" })).toThrow();
    expect(branchIdParamsSchema.parse({ id: "65f1f2f3f4f5f6f7f8f9f0a1" }).id).toBe("65f1f2f3f4f5f6f7f8f9f0a1");

    expect(() => updateBranchSchema.parse({})).toThrow();
    expect(() => updateBranchSchema.parse({ isActive: true })).toThrow(); // protected/unknown for PATCH /:id
    expect(updateBranchSchema.parse({ name: "New Name" }).name).toBe("New Name");

    expect(updateBranchStatusSchema.parse({ isActive: false }).isActive).toBe(false);
    expect(() => updateBranchStatusSchema.parse({ isActive: "false" as never })).toThrow();

    const q = listBranchesQuerySchema.parse({ page: "2", limit: "10", isActive: "true", sortBy: "code", sortOrder: "asc" });
    expect(q.page).toBe(2);
    expect(q.limit).toBe(10);
    expect(q.isActive).toBe(true);
    expect(q.sortBy).toBe("code");
  });
});
