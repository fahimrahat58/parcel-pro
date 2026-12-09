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

const makeSafeUser = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0b2"),
  name: "Operator One",
  email: "operator@example.com",
  phone: "+8801700000000",
  role: "operator",
  status: "active",
  branchId: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0c3"),
  authProviders: ["local"],
  isEmailVerified: false,
  mustChangePassword: true,
  lastLoginAt: new Date("2026-02-01T00:00:00.000Z"),
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-02T00:00:00.000Z"),
  tokenVersion: 3, // must never leak
  passwordHash: "secret-hash", // must never leak
  failedLoginCount: 2,
  lockUntil: new Date("2026-01-03T00:00:00.000Z"),
  google: { googleId: "g1", email: "operator@example.com" },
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

const expectNoSensitiveFields = (obj: Record<string, unknown>) => {
  expect(obj).not.toHaveProperty("passwordHash");
  expect(obj).not.toHaveProperty("tokenVersion");
  expect(obj).not.toHaveProperty("failedLoginCount");
  expect(obj).not.toHaveProperty("lockUntil");
  expect(obj).not.toHaveProperty("google");
  expect(obj).not.toHaveProperty("refreshTokenHash");
  expect(obj).not.toHaveProperty("resetTokenHash");
};

describe("Admin user read routes (P3-H.3.2)", () => {
  it("rejects unauthenticated requests", async () => {
    const { createApp } = await import("../app");
    const app = createApp();

    const list = await request(app).get("/api/v1/admin/users");
    expect(list.status).toBe(401);
    expect(list.body.error.code).toBe("AUTH_REQUIRED");

    const detail = await request(app).get("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2");
    expect(detail.status).toBe(401);
    expect(detail.body.error.code).toBe("AUTH_REQUIRED");
  });

  it("rejects customer and operator users (admin only)", async () => {
    for (const role of ["customer", "operator"] as const) {
      vi.resetModules();
      setBaseEnv();
      const { app, token } = await loadAppWithAuth(makeUser({ role, email: `${role}@example.com` }));
      const list = await request(app).get("/api/v1/admin/users").set("Authorization", `Bearer ${token}`);
      expect(list.status).toBe(403);
      expect(list.body.error.code).toBe("ADMIN_ACCOUNT_REQUIRED");

      const detail = await request(app)
        .get("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2")
        .set("Authorization", `Bearer ${token}`);
      expect(detail.status).toBe(403);
      expect(detail.body.error.code).toBe("ADMIN_ACCOUNT_REQUIRED");
    }
  });

  it("lists users for admin with filters/pagination and safe DTO", async () => {
    const { userService } = await import("../modules/users/user.service");
    const listSpy = vi.spyOn(userService, "listAdminUsers").mockResolvedValue({
      items: [makeSafeUser() as never],
      meta: { page: 2, limit: 10, total: 21, pages: 3, sortBy: "createdAt", sortOrder: "desc" },
    });
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .get("/api/v1/admin/users?page=2&limit=10&role=operator&status=active&branchId=65f1f2f3f4f5f6f7f8f9f0c3&search=oper")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.meta).toEqual({ page: 2, limit: 10, total: 21, pages: 3, sortBy: "createdAt", sortOrder: "desc" });
    expect(listSpy).toHaveBeenCalledWith(
      {
        role: "operator",
        status: "active",
        branchId: "65f1f2f3f4f5f6f7f8f9f0c3",
        search: "oper",
      },
      { page: 2, limit: 10, sortBy: "createdAt", sortOrder: "desc" },
    );

    const dto = res.body.data.items[0];
    expect(dto.id).toBe("65f1f2f3f4f5f6f7f8f9f0b2");
    expect(dto.branchId).toBe("65f1f2f3f4f5f6f7f8f9f0c3");
    expectNoSensitiveFields(dto);
  });

  it("returns empty result with correct pagination metadata", async () => {
    const { userService } = await import("../modules/users/user.service");
    vi.spyOn(userService, "listAdminUsers").mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 20, total: 0, pages: 1, sortBy: "createdAt", sortOrder: "desc" },
    });
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app).get("/api/v1/admin/users?search=nobody").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([]);
    expect(res.body.data.meta.total).toBe(0);
    expect(res.body.data.meta.pages).toBe(1);
  });

  it("rejects unknown query fields and invalid query values", async () => {
    const { app, token } = await loadAppWithAuth(makeUser());

    const unknown = await request(app)
      .get("/api/v1/admin/users?role=admin&foo=bar")
      .set("Authorization", `Bearer ${token}`);
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe("VALIDATION_ERROR");

    const badBranch = await request(app)
      .get("/api/v1/admin/users?branchId=not-an-id")
      .set("Authorization", `Bearer ${token}`);
    expect(badBranch.status).toBe(400);
    expect(badBranch.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns a single user for admin and excludes sensitive fields", async () => {
    const { userService } = await import("../modules/users/user.service");
    const getSpy = vi.spyOn(userService, "getAdminUserById").mockResolvedValue(makeSafeUser() as never);
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .get("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(getSpy).toHaveBeenCalledWith("65f1f2f3f4f5f6f7f8f9f0b2");
    expect(res.body.data.user.id).toBe("65f1f2f3f4f5f6f7f8f9f0b2");
    expect(res.body.data.user.email).toBe("operator@example.com");
    expectNoSensitiveFields(res.body.data.user);
  });

  it("rejects invalid ObjectId param before service lookup", async () => {
    const { userService } = await import("../modules/users/user.service");
    const getSpy = vi.spyOn(userService, "getAdminUserById").mockResolvedValue(makeSafeUser() as never);
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .get("/api/v1/admin/users/not-an-id")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(getSpy).not.toHaveBeenCalled();
  });

  it("returns standard not-found response when user does not exist", async () => {
    const { userService } = await import("../modules/users/user.service");
    const { AppError } = await import("../errors/AppError");
    vi.spyOn(userService, "getAdminUserById").mockRejectedValue(
      new AppError("User not found", 404, { code: "USER_NOT_FOUND" }),
    );
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .get("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("USER_NOT_FOUND");
  });
});
describe("Admin user mutation routes (P3-H.3.3)", () => {
  it("rejects unauthenticated mutation requests", async () => {
    const { createApp } = await import("../app");
    const app = createApp();

    const create = await request(app).post("/api/v1/admin/users/staff").send({});
    expect(create.status).toBe(401);
    expect(create.body.error.code).toBe("AUTH_REQUIRED");

    const status = await request(app).patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/status").send({ status: "suspended" });
    expect(status.status).toBe(401);
    expect(status.body.error.code).toBe("AUTH_REQUIRED");

    const branch = await request(app).patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/branch").send({ branchId: "65f1f2f3f4f5f6f7f8f9f0c3" });
    expect(branch.status).toBe(401);
    expect(branch.body.error.code).toBe("AUTH_REQUIRED");
  });

  it("rejects customer and operator for mutation routes (admin only)", async () => {
    for (const role of ["customer", "operator"] as const) {
      vi.resetModules();
      setBaseEnv();
      const { app, token } = await loadAppWithAuth(makeUser({ role, email: role + "@example.com" }));

      const create = await request(app)
        .post("/api/v1/admin/users/staff")
        .set("Authorization", "Bearer " + token)
        .send({ name: "Op", email: "op@example.com", role: "operator", branchId: "65f1f2f3f4f5f6f7f8f9f0c3", password: "StrongPass123!" });
      expect(create.status).toBe(403);
      expect(create.body.error.code).toBe("ADMIN_ACCOUNT_REQUIRED");

      const status = await request(app)
        .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/status")
        .set("Authorization", "Bearer " + token)
        .send({ status: "suspended" });
      expect(status.status).toBe(403);
      expect(status.body.error.code).toBe("ADMIN_ACCOUNT_REQUIRED");

      const branch = await request(app)
        .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/branch")
        .set("Authorization", "Bearer " + token)
        .send({ branchId: "65f1f2f3f4f5f6f7f8f9f0c3" });
      expect(branch.status).toBe(403);
      expect(branch.body.error.code).toBe("ADMIN_ACCOUNT_REQUIRED");
    }
  });

  it("creates staff user and returns safe DTO only", async () => {
    const { userService } = await import("../modules/users/user.service");
    const createSpy = vi.spyOn(userService, "createAdminManagedUser").mockResolvedValue(makeSafeUser({
      role: "operator",
      email: "newop@example.com",
      mustChangePassword: true,
      passwordHash: "argon2-secret",
      tokenVersion: 9,
    }) as never);
    const { app, token } = await loadAppWithAuth(makeUser({ name: "Root Admin" }));

    const res = await request(app)
      .post("/api/v1/admin/users/staff")
      .set("Authorization", "Bearer " + token)
      .send({
        name: "  New Operator  ",
        email: "  NEWOP@EXAMPLE.COM ",
        phone: " +8801700000000 ",
        role: "operator",
        branchId: "65f1f2f3f4f5f6f7f8f9f0c3",
        password: "StrongPass123!",
        mustChangePassword: true,
      });

    expect(res.status).toBe(201);
    expect(createSpy).toHaveBeenCalledTimes(1);
    const arg = createSpy.mock.calls[0]?.[0] as unknown as Record<string, unknown>;
    expect(arg.actorRole).toBe("admin");
    expect(arg.role).toBe("operator");
    expect(arg.branchId).toBe("65f1f2f3f4f5f6f7f8f9f0c3");
    expect(arg.password).toBe("StrongPass123!");
    expect(arg.email).toBe("newop@example.com");
    expect(res.body.data.user.email).toBe("newop@example.com");
    expectNoSensitiveFields(res.body.data.user);
    expect(JSON.stringify(res.body)).not.toContain("argon2-secret");
    expect(JSON.stringify(res.body)).not.toContain("StrongPass123!");
  });

  it("rejects invalid staff-create payloads (operator missing branch / admin with branch / unknown field)", async () => {
    const { app, token } = await loadAppWithAuth(makeUser());
    const { userService } = await import("../modules/users/user.service");
    const spy = vi.spyOn(userService, "createAdminManagedUser").mockResolvedValue(makeSafeUser() as never);

    const missingBranch = await request(app)
      .post("/api/v1/admin/users/staff")
      .set("Authorization", "Bearer " + token)
      .send({ name: "Op", email: "op@example.com", role: "operator", password: "StrongPass123!" });
    expect(missingBranch.status).toBe(400);
    expect(missingBranch.body.error.code).toBe("VALIDATION_ERROR");

    const adminWithBranch = await request(app)
      .post("/api/v1/admin/users/staff")
      .set("Authorization", "Bearer " + token)
      .send({ name: "Admin", email: "admin2@example.com", role: "admin", branchId: "65f1f2f3f4f5f6f7f8f9f0c3", password: "StrongPass123!" });
    expect(adminWithBranch.status).toBe(400);
    expect(adminWithBranch.body.error.code).toBe("VALIDATION_ERROR");

    const unknown = await request(app)
      .post("/api/v1/admin/users/staff")
      .set("Authorization", "Bearer " + token)
      .send({ name: "Admin", email: "admin2@example.com", role: "admin", password: "StrongPass123!", hacker: true });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe("VALIDATION_ERROR");

    expect(spy).not.toHaveBeenCalled();
  });

  it("maps duplicate email on staff create to conflict", async () => {
    const { userService } = await import("../modules/users/user.service");
    const { AppError } = await import("../errors/AppError");
    vi.spyOn(userService, "createAdminManagedUser").mockRejectedValue(new AppError("Email already exists", 409, { code: "EMAIL_ALREADY_EXISTS" }));
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .post("/api/v1/admin/users/staff")
      .set("Authorization", "Bearer " + token)
      .send({ name: "Admin", email: "admin2@example.com", role: "admin", password: "StrongPass123!" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_ALREADY_EXISTS");
  });

  it("updates user status and returns safe DTO; rejects invalid status/id", async () => {
    const { userService } = await import("../modules/users/user.service");
    const spy = vi.spyOn(userService, "updateAccountStatus").mockResolvedValue(makeSafeUser({ status: "suspended", tokenVersion: 4 }) as never);
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/status")
      .set("Authorization", "Bearer " + token)
      .send({ status: "suspended" });

    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith("65f1f2f3f4f5f6f7f8f9f0b2", "suspended", expect.objectContaining({ actorRole: "admin" }));
    expect(res.body.data.user.status).toBe("suspended");
    expectNoSensitiveFields(res.body.data.user);

    const badStatus = await request(app)
      .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/status")
      .set("Authorization", "Bearer " + token)
      .send({ status: "paused" });
    expect(badStatus.status).toBe(400);
    expect(badStatus.body.error.code).toBe("VALIDATION_ERROR");

    const badId = await request(app)
      .patch("/api/v1/admin/users/not-an-id/status")
      .set("Authorization", "Bearer " + token)
      .send({ status: "suspended" });
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("maps last-active-admin / operator-reactivation guard errors", async () => {
    const { userService } = await import("../modules/users/user.service");
    const { AppError } = await import("../errors/AppError");
    const { app, token } = await loadAppWithAuth(makeUser());
    const spy = vi.spyOn(userService, "updateAccountStatus");

    spy.mockRejectedValueOnce(new AppError("Cannot suspend or deactivate the last active admin account", 409, { code: "LAST_ACTIVE_ADMIN" }));
    const lastAdmin = await request(app)
      .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/status")
      .set("Authorization", "Bearer " + token)
      .send({ status: "deactivated" });
    expect(lastAdmin.status).toBe(409);
    expect(lastAdmin.body.error.code).toBe("LAST_ACTIVE_ADMIN");

    spy.mockRejectedValueOnce(new AppError("Operator branch assignment is required", 403, { code: "OPERATOR_BRANCH_REQUIRED" }));
    const branchReq = await request(app)
      .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/status")
      .set("Authorization", "Bearer " + token)
      .send({ status: "active" });
    expect(branchReq.status).toBe(403);
    expect(branchReq.body.error.code).toBe("OPERATOR_BRANCH_REQUIRED");
  });

  it("assigns operator branch and returns safe DTO; rejects invalid inputs", async () => {
    const { userService } = await import("../modules/users/user.service");
    const spy = vi.spyOn(userService, "assignOperatorBranch").mockResolvedValue(makeSafeUser({ branchId: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0d4"), tokenVersion: 4 }) as never);
    const { app, token } = await loadAppWithAuth(makeUser());

    const res = await request(app)
      .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/branch")
      .set("Authorization", "Bearer " + token)
      .send({ branchId: "65f1f2f3f4f5f6f7f8f9f0d4" });

    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ userId: "65f1f2f3f4f5f6f7f8f9f0b2", branchId: "65f1f2f3f4f5f6f7f8f9f0d4", actorRole: "admin" }));
    expect(res.body.data.user.branchId).toBe("65f1f2f3f4f5f6f7f8f9f0d4");
    expectNoSensitiveFields(res.body.data.user);

    const badId = await request(app)
      .patch("/api/v1/admin/users/not-an-id/branch")
      .set("Authorization", "Bearer " + token)
      .send({ branchId: "65f1f2f3f4f5f6f7f8f9f0d4" });
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe("VALIDATION_ERROR");

    const badBranch = await request(app)
      .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/branch")
      .set("Authorization", "Bearer " + token)
      .send({ branchId: "nope" });
    expect(badBranch.status).toBe(400);
    expect(badBranch.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("maps branch-assignment service errors (not operator / inactive branch / missing target)", async () => {
    const { userService } = await import("../modules/users/user.service");
    const { AppError } = await import("../errors/AppError");
    const { app, token } = await loadAppWithAuth(makeUser());
    const spy = vi.spyOn(userService, "assignOperatorBranch");

    spy.mockRejectedValueOnce(new AppError("Branch assignment is only allowed for operator accounts", 409, { code: "BRANCH_ASSIGNMENT_ROLE_INVALID" }));
    const notOperator = await request(app)
      .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/branch")
      .set("Authorization", "Bearer " + token)
      .send({ branchId: "65f1f2f3f4f5f6f7f8f9f0d4" });
    expect(notOperator.status).toBe(409);
    expect(notOperator.body.error.code).toBe("BRANCH_ASSIGNMENT_ROLE_INVALID");

    spy.mockRejectedValueOnce(new AppError("Operator branch is inactive", 403, { code: "OPERATOR_BRANCH_INACTIVE" }));
    const inactive = await request(app)
      .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/branch")
      .set("Authorization", "Bearer " + token)
      .send({ branchId: "65f1f2f3f4f5f6f7f8f9f0d4" });
    expect(inactive.status).toBe(403);
    expect(inactive.body.error.code).toBe("OPERATOR_BRANCH_INACTIVE");

    spy.mockRejectedValueOnce(new AppError("User not found", 404, { code: "USER_NOT_FOUND" }));
    const missing = await request(app)
      .patch("/api/v1/admin/users/65f1f2f3f4f5f6f7f8f9f0b2/branch")
      .set("Authorization", "Bearer " + token)
      .send({ branchId: "65f1f2f3f4f5f6f7f8f9f0d4" });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("USER_NOT_FOUND");
  });
});
