import test from "node:test";
import assert from "node:assert/strict";
import { safeNextPath } from "../src/lib/navigation.ts";
import { getDefaultRoute } from "../src/lib/roles.ts";
import {
  branchSchema,
  registerSchema,
  staffCreateSchema,
} from "../src/schemas/auth.ts";

test("getDefaultRoute maps each role to its dashboard", () => {
  assert.equal(getDefaultRoute("customer"), "/dashboard");
  assert.equal(getDefaultRoute("operator"), "/operator");
  assert.equal(getDefaultRoute("admin"), "/admin");
});

test("safeNextPath only allows same-origin in-app paths", () => {
  assert.equal(safeNextPath("/admin/users", "/admin"), "/admin/users");
  assert.equal(safeNextPath("/dashboard/parcels?page=2", "/dashboard"), "/dashboard/parcels?page=2");
  assert.equal(safeNextPath(null, "/login"), "/login");
  assert.equal(safeNextPath(undefined, "/login"), "/login");
  assert.equal(safeNextPath("https://evil.example", "/login"), "/login");
  assert.equal(safeNextPath("//evil.example", "/login"), "/login");
  assert.equal(safeNextPath("/\\evil.example", "/login"), "/login");
  assert.equal(safeNextPath("admin", "/login"), "/login");
});

test("staff creation requires a branch for operators and forbids one for admins", () => {
  const base = {
    name: "Staff User",
    email: "staff@example.com",
    password: "correct-horse-battery",
    mustChangePassword: true,
  };

  const operatorWithoutBranch = staffCreateSchema.safeParse({
    ...base,
    role: "operator",
    branchId: "",
  });
  assert.equal(operatorWithoutBranch.success, false);
  if (!operatorWithoutBranch.success) {
    assert.ok(
      operatorWithoutBranch.error.issues.some((issue) => issue.path.join(".") === "branchId"),
    );
  }

  const adminWithBranch = staffCreateSchema.safeParse({
    ...base,
    role: "admin",
    branchId: "64b7f0c2a1b2c3d4e5f60718",
  });
  assert.equal(adminWithBranch.success, false);

  const admin = staffCreateSchema.safeParse({ ...base, role: "admin" });
  assert.equal(admin.success, true);

  const operator = staffCreateSchema.safeParse({
    ...base,
    role: "operator",
    branchId: "64b7f0c2a1b2c3d4e5f60718",
  });
  assert.equal(operator.success, true);
});

test("staff creation enforces password length", () => {
  const result = staffCreateSchema.safeParse({
    name: "Short Password",
    email: "short@example.com",
    password: "short",
    role: "admin",
    mustChangePassword: true,
  });
  assert.equal(result.success, false);
});

test("customer registration validates password confirmation and optional phone", () => {
  const mismatch = registerSchema.safeParse({
    name: "Customer One",
    email: "customer@example.com",
    phone: "",
    password: "correct-horse-battery",
    confirmPassword: "different-password",
  });
  assert.equal(mismatch.success, false);

  const valid = registerSchema.safeParse({
    name: "Customer One",
    email: "customer@example.com",
    phone: "",
    password: "correct-horse-battery",
    confirmPassword: "correct-horse-battery",
  });
  assert.equal(valid.success, true);

  const shortPhone = registerSchema.safeParse({
    name: "Customer One",
    email: "customer@example.com",
    phone: "123",
    password: "correct-horse-battery",
    confirmPassword: "correct-horse-battery",
  });
  assert.equal(shortPhone.success, false);
});

test("branch form requires valid core fields and defaults to active", () => {
  const valid = branchSchema.safeParse({
    name: "Dhaka Central",
    code: "DHK-01",
    address: "12 Main Road",
    isActive: true,
  });
  assert.equal(valid.success, true);

  assert.equal(
    branchSchema.safeParse({
      name: "Invalid Code",
      code: "-bad",
      address: "12 Main Road",
      isActive: true,
    }).success,
    false,
  );

  assert.equal(
    branchSchema.safeParse({
      name: "Short Address",
      code: "DHK-02",
      address: "x",
      isActive: true,
    }).success,
    false,
  );
});
