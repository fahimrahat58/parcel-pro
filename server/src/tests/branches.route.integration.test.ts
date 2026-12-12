import request from "supertest";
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
  process.env.AUTH_RATE_LIMIT_MAX = "100";
};

const makeUser = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0a1"),
  name: "Admin User",
  email: "admin@example.com",
  role: "admin",
  status: "active",
  branchId: undefined,
  authProviders: ["local"],
  isEmailVerified: true,
  mustChangePassword: false,
  tokenVersion: 0,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

const makeBranch = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0b2"),
  name: "Dhaka Mirpur",
  code: "DHK-MIR-01",
  address: "Mirpur 10, Dhaka",
  district: "Dhaka",
  area: "Mirpur",
  phone: "+8801700000000",
  isActive: true,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

beforeAll(() => setBaseEnv());
beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  setBaseEnv();
});

const loadAppWithAuth = async (user: ReturnType<typeof makeUser>) => {
  const { sessionService } = await import("../modules/sessions/session.service");
  const { userService } = await import("../modules/users/user.service");
  const { signAccessToken } = await import("../utils/jwt");
  const sessionId = new Types.ObjectId().toString();
  vi.spyOn(sessionService, "validateActiveSessionById").mockResolvedValue({
    _id: new Types.ObjectId(sessionId),
    userId: user._id,
    tokenFamilyId: "fam-1",
  } as never);
  vi.spyOn(userService, "findById").mockResolvedValue(user as never);
  const token = signAccessToken({
    userId: String(user._id),
    role: user.role as "admin" | "customer" | "operator",
    tokenVersion: user.tokenVersion as number,
    sessionId,
  });
  const { createApp } = await import("../app");
  return { app: createApp(), token };
};

describe("Branch routes (P3-H.1)", () => {
  it("rejects unauthenticated requests", async () => {
    const { createApp } = await import("../app");
    const app = createApp();

    const res = await request(app).get("/api/v1/branches");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("AUTH_REQUIRED");
  });

  it("rejects customer and operator users (admin only)", async () => {
    for (const role of ["customer", "operator"] as const) {
      vi.resetModules();
      setBaseEnv();
      const { app, token } = await loadAppWithAuth(makeUser({ role, email: `${role}@example.com` }));
      const res = await request(app).get("/api/v1/branches").set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("ADMIN_ACCOUNT_REQUIRED");
    }
  });

  it("allows admin to create a branch", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    const createSpy = vi.spyOn(branchService, "create").mockResolvedValue(makeBranch() as never);
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Dhaka Mirpur", code: "dhk-mir-01", address: "Mirpur 10, Dhaka", district: "Dhaka" });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.branch.code).toBe("DHK-MIR-01");
    expect(createSpy).toHaveBeenCalled();
    const actorArg = createSpy.mock.calls[0]?.[1] as { actorUserId?: string; actorRole?: string } | undefined;
    expect(actorArg?.actorRole).toBe("admin");
    expect(typeof actorArg?.actorUserId).toBe("string");
  });

  it("returns validation error for invalid create payload / unknown field", async () => {
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Dhaka", code: "DHK", address: "Addr", role: "admin" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns conflict for duplicate branch code", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    const { AppError } = await import("../errors/AppError");
    vi.spyOn(branchService, "create").mockRejectedValue(new AppError("Branch code already exists", 409, { code: "BRANCH_CODE_CONFLICT" }));
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Dhaka Mirpur", code: "DHK-MIR-01", address: "Mirpur 10, Dhaka" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("BRANCH_CODE_CONFLICT");
  });

  it("lists branches for admin with filters/pagination", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    const listSpy = vi.spyOn(branchService, "list").mockResolvedValue({
      items: [makeBranch() as never],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1, sortBy: "createdAt", sortOrder: "desc" },
    });
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .get("/api/v1/branches?page=1&limit=20&isActive=true&search=DHK")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.meta.total).toBe(1);
    expect(listSpy).toHaveBeenCalled();
  });

  it("returns 400 for invalid branch id param", async () => {
    const { app, token } = await loadAppWithAuth(makeUser());
    const res = await request(app).get("/api/v1/branches/not-an-id").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 for missing branch", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    vi.spyOn(branchService, "findById").mockResolvedValue(null);
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .get("/api/v1/branches/65f1f2f3f4f5f6f7f8f9f0b2")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("BRANCH_NOT_FOUND");
  });

  it("gets, updates, and changes status for a branch", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    vi.spyOn(branchService, "findById").mockResolvedValue(makeBranch() as never);
    vi.spyOn(branchService, "update").mockResolvedValue(makeBranch({ name: "Updated" }) as never);
    vi.spyOn(branchService, "setStatus").mockResolvedValue(makeBranch({ isActive: false }) as never);
    const { app, token } = await loadAppWithAuth(makeUser());
    const id = "65f1f2f3f4f5f6f7f8f9f0b2";

    const getRes = await request(app).get(`/api/v1/branches/${id}`).set("Authorization", `Bearer ${token}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.branch.id).toBe(id);

    const patchRes = await request(app)
      .patch(`/api/v1/branches/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Updated" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.branch.name).toBe("Updated");

    const statusRes = await request(app)
      .patch(`/api/v1/branches/${id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ isActive: false });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.branch.isActive).toBe(false);
  });

  it("rejects invalid status payload and invalid update payload", async () => {
    const { app, token } = await loadAppWithAuth(makeUser());
    const id = "65f1f2f3f4f5f6f7f8f9f0b2";

    const badStatus = await request(app)
      .patch(`/api/v1/branches/${id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ isActive: "false" });
    expect(badStatus.status).toBe(400);

    const badUpdate = await request(app)
      .patch(`/api/v1/branches/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ isActive: false });
    expect(badUpdate.status).toBe(400);
  });

  it("public listing is anonymous, active-only, searchable/filterable, and returns safe fields only", async () => {
    const { branchService } = await import("../modules/branches/branch.service");
    const inactive = makeBranch({ _id: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0b3"), name: "Inactive", code: "OLD-1", isActive: false });
    const active = makeBranch();
    const listSpy = vi.spyOn(branchService, "list").mockResolvedValue({
      items: [active as never],
      meta: { page: 1, limit: 50, total: 1, totalPages: 1, sortBy: "name", sortOrder: "asc" },
    });
    const { createApp } = await import("../app");
    const app = createApp();

    const res = await request(app).get("/api/v1/public/branches?search=Mir&district=Dhaka&page=1&limit=50");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.items).toHaveLength(1);
    const item = res.body.data.items[0];
    expect(item).toMatchObject({ id: String(active._id), name: active.name, code: active.code, district: "Dhaka", area: "Mirpur", address: active.address });
    expect(item).not.toHaveProperty("phone");
    expect(item).not.toHaveProperty("isActive");
    expect(item).not.toHaveProperty("createdAt");
    expect(item).not.toHaveProperty("updatedAt");

    expect(listSpy).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: true, search: "Mir", district: "Dhaka" }),
      expect.objectContaining({ page: 1, limit: 50, sortBy: "name", sortOrder: "asc" }),
    );
    expect(res.body.data.items.find((x: { code: string }) => x.code === inactive.code)).toBeUndefined();
  });

  it("public listing rejects invalid query params (no isActive toggle exposed)", async () => {
    const { createApp } = await import("../app");
    const app = createApp();
    const res = await request(app).get("/api/v1/public/branches?isActive=false");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

});
