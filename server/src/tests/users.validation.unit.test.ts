import { describe, expect, it } from "vitest";
import {
  assignOperatorBranchSchema,
  createAdminManagedUserSchema,
  listUsersQuerySchema,
  updateUserStatusSchema,
  userIdParamsSchema,
} from "../modules/users/user.validation";

const validObjectId = "65f1f2f3f4f5f6f7f8f9f0a1";
const validBranchId = "65f1f2f3f4f5f6f7f8f9f0b2";

describe("user validation (P3-H.3.1)", () => {
  it("accepts valid operator creation payload", () => {
    const parsed = createAdminManagedUserSchema.parse({
      name: "  Operator One  ",
      email: "  OP@EXAMPLE.COM ",
      phone: " +15550000001 ",
      role: "operator",
      branchId: validBranchId,
      password: "StrongPass123!",
      mustChangePassword: true,
    });
    expect(parsed.name).toBe("Operator One");
    expect(parsed.email).toBe("op@example.com");
    expect(parsed.role).toBe("operator");
    expect(parsed.branchId).toBe(validBranchId);
  });

  it("accepts valid admin creation payload without branchId", () => {
    const parsed = createAdminManagedUserSchema.parse({
      name: "Admin User",
      email: "admin@example.com",
      role: "admin",
      password: "StrongPass123!",
    });
    expect(parsed.role).toBe("admin");
    expect(parsed.branchId).toBeUndefined();
  });

  it("rejects operator creation without branchId", () => {
    const result = createAdminManagedUserSchema.safeParse({
      name: "Operator One",
      email: "op@example.com",
      role: "operator",
      password: "StrongPass123!",
    });
    expect(result.success).toBe(false);
  });

  it("rejects admin creation with branchId", () => {
    const result = createAdminManagedUserSchema.safeParse({
      name: "Admin User",
      email: "admin@example.com",
      role: "admin",
      branchId: validBranchId,
      password: "StrongPass123!",
    });
    expect(result.success).toBe(false);
  });

  it("rejects customer role for admin-managed staff creation", () => {
    const result = createAdminManagedUserSchema.safeParse({
      name: "Customer User",
      email: "customer@example.com",
      role: "customer",
      password: "StrongPass123!",
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid ObjectId in params", () => {
    expect(userIdParamsSchema.safeParse({ id: "not-an-id" }).success).toBe(false);
  });

  it("rejects unknown privileged fields on create", () => {
    const result = createAdminManagedUserSchema.safeParse({
      name: "Admin User",
      email: "admin@example.com",
      role: "admin",
      password: "StrongPass123!",
      tokenVersion: 99,
      status: "suspended",
      passwordHash: "bad",
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid status value", () => {
    expect(updateUserStatusSchema.safeParse({ status: "deleted" }).success).toBe(false);
  });

  it("accepts valid status and branch assignment schemas", () => {
    expect(updateUserStatusSchema.parse({ status: "deactivated" }).status).toBe("deactivated");
    expect(assignOperatorBranchSchema.parse({ branchId: validBranchId }).branchId).toBe(validBranchId);
  });

  it("parses and bounds list query params; rejects unknown keys", () => {
    const parsed = listUsersQuerySchema.parse({
      page: "2",
      limit: "10",
      role: "operator",
      status: "active",
      branchId: validObjectId,
      search: "  ali  ",
      sortBy: "email",
      sortOrder: "asc",
    });
    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(10);
    expect(parsed.search).toBe("ali");

    expect(listUsersQuerySchema.safeParse({ page: 1, limit: 10, isAdmin: true }).success).toBe(false);
  });
});
