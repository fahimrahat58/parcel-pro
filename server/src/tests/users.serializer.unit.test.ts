import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { toAdminUserDto } from "../modules/users/user.serializer";
import type { SafeUserRecord } from "../modules/users/user.service";

describe("toAdminUserDto (P3-H.3.1)", () => {
  it("exposes only safe admin-management fields", () => {
    const user = {
      _id: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0a1"),
      name: "Operator One",
      email: "op@example.com",
      phone: "+15550000001",
      role: "operator",
      status: "active",
      branchId: new Types.ObjectId("65f1f2f3f4f5f6f7f8f9f0b2"),
      authProviders: ["local"],
      isEmailVerified: false,
      mustChangePassword: true,
      lastLoginAt: new Date("2026-01-01T00:00:00.000Z"),
      createdAt: new Date("2026-01-02T00:00:00.000Z"),
      updatedAt: new Date("2026-01-03T00:00:00.000Z"),
      tokenVersion: 7,
      passwordHash: "argon2-secret-hash",
      failedLoginCount: 3,
      lockUntil: new Date("2026-01-04T00:00:00.000Z"),
      google: { googleId: "google-sub-123", email: "op@example.com", emailVerified: true, linkedAt: new Date() },
    } as unknown as SafeUserRecord & Record<string, unknown>;

    const dto = toAdminUserDto(user) as unknown as Record<string, unknown>;

    expect(dto).toEqual({
      id: "65f1f2f3f4f5f6f7f8f9f0a1",
      name: "Operator One",
      email: "op@example.com",
      phone: "+15550000001",
      role: "operator",
      status: "active",
      branchId: "65f1f2f3f4f5f6f7f8f9f0b2",
      authProviders: ["local"],
      isEmailVerified: false,
      mustChangePassword: true,
      lastLoginAt: new Date("2026-01-01T00:00:00.000Z"),
      createdAt: new Date("2026-01-02T00:00:00.000Z"),
      updatedAt: new Date("2026-01-03T00:00:00.000Z"),
    });

    expect(dto).not.toHaveProperty("passwordHash");
    expect(dto).not.toHaveProperty("tokenVersion");
    expect(dto).not.toHaveProperty("failedLoginCount");
    expect(dto).not.toHaveProperty("lockUntil");
    expect(dto).not.toHaveProperty("google");
    expect(dto).not.toHaveProperty("refreshToken");
    expect(dto).not.toHaveProperty("sessionId");
  });
});
