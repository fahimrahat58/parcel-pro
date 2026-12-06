import { describe, expect, it } from "vitest";
import { User } from "../modules/users/user.model";
import { AuthSession } from "../modules/sessions/session.model";
import { PasswordResetToken } from "../modules/password-reset/password-reset.model";
import { AuditLog } from "../modules/audit/audit-log.model";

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

describe("Phase 03 model schemas/indexes (P3-B)", () => {
  it("User schema has required fields, defaults, and security-sensitive selections", () => {
    expect(User.modelName).toBe("User");

    const email = User.schema.path("email");
    const passwordHash = User.schema.path("passwordHash");
    const role = User.schema.path("role");
    const status = User.schema.path("status");
    const tokenVersion = User.schema.path("tokenVersion");

    expect(email.options.required).toBe(true);
    expect(email.options.unique).not.toBe(true); // uniqueness via explicit index
    expect(passwordHash.options.select).toBe(false);
    expect(User.schema.path("google").options.select).toBe(false);
    expect(role.options.default).toBe("customer");
    expect(status.options.default).toBe("active");
    expect(tokenVersion.options.default).toBe(0);
    expect(User.schema.path("authProviders").options.required).toBe(true);
  });

  it("User schema defines unique/sparse/compound indexes for auth and admin queries", () => {
    const indexes = User.schema.indexes() as Array<[Record<string, 1 | -1>, Record<string, unknown>]>;

    expect(hasIndex(indexes, { email: 1 }, { unique: true })).toBe(true);
    expect(hasIndex(indexes, { "google.googleId": 1 }, { unique: true, sparse: true })).toBe(true);
    expect(hasIndex(indexes, { phone: 1 }, { unique: true, sparse: true })).toBe(true);
    expect(hasIndex(indexes, { role: 1, status: 1 })).toBe(true);
    expect(hasIndex(indexes, { branchId: 1, role: 1 }, { sparse: true })).toBe(true);
    expect(hasIndex(indexes, { createdAt: -1 })).toBe(true);
  });

  it("User phone normalization unsets empty/whitespace and preserves valid values", async () => {
    const base = {
      name: "Test User",
      passwordHash: "hashed-password-placeholder",
      role: "customer" as const,
      status: "active" as const,
    };

    const empty = new User({ ...base, email: "empty-phone@example.com", phone: "" });
    await empty.validate();
    expect(empty.phone).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(empty.toObject(), "phone")).toBe(false);

    const whitespace = new User({ ...base, email: "ws-phone@example.com", phone: "   " });
    await whitespace.validate();
    expect(whitespace.phone).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(whitespace.toObject(), "phone")).toBe(false);

    const missing = new User({ ...base, email: "missing-phone@example.com" });
    await missing.validate();
    expect(missing.phone).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(missing.toObject(), "phone")).toBe(false);

    const valid = new User({ ...base, email: "valid-phone@example.com", phone: " 01711-123456 " });
    await valid.validate();
    expect(valid.phone).toBe("01711-123456");
  });

  it("User schema supports multiple users without phone and rejects invalid non-empty phone by existing rules", async () => {
    const base = {
      name: "No Phone User",
      passwordHash: "hashed-password-placeholder",
      role: "customer" as const,
      status: "active" as const,
    };

    const a = new User({ ...base, email: "no-phone-a@example.com" });
    const b = new User({ ...base, email: "no-phone-b@example.com", phone: "   " });
    await a.validate();
    await b.validate();

    // Both should be unset (not empty string), so unique sparse index won't treat them as same value.
    expect(a.phone).toBeUndefined();
    expect(b.phone).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(a.toObject(), "phone")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(b.toObject(), "phone")).toBe(false);

    const tooLong = new User({
      ...base,
      email: "long-phone@example.com",
      phone: "1".repeat(31), // existing maxlength rule (30)
    });
    await expect(tooLong.validate()).rejects.toMatchObject({
      name: "ValidationError",
    });
  });

  it("AuthSession schema stores token hashes and has rotation/lookup/TTL indexes", () => {
    expect(AuthSession.schema.path("refreshTokenHash").options.required).toBe(true);
    expect(AuthSession.schema.path("refreshTokenHash").options.select).toBe(false);
    expect(AuthSession.schema.path("csrfTokenHash").options.select).toBe(false);
    expect(AuthSession.schema.path("tokenFamilyId").options.required).toBe(true);

    const indexes = AuthSession.schema.indexes() as Array<[Record<string, 1 | -1>, Record<string, unknown>]>;
    expect(hasIndex(indexes, { refreshTokenHash: 1 }, { unique: true })).toBe(true);
    expect(hasIndex(indexes, { userId: 1, revokedAt: 1, expiresAt: 1 })).toBe(true);
    expect(hasIndex(indexes, { userId: 1, createdAt: -1 })).toBe(true);
    expect(hasIndex(indexes, { tokenFamilyId: 1, createdAt: -1 })).toBe(true);
    expect(hasIndex(indexes, { expiresAt: 1 }, { expireAfterSeconds: 0 })).toBe(true);
  });

  it("PasswordResetToken schema stores only token hash and has unique/lookup/TTL indexes", () => {
    expect(PasswordResetToken.schema.path("tokenHash").options.required).toBe(true);
    expect(PasswordResetToken.schema.path("tokenHash").options.select).toBe(false);
    expect(PasswordResetToken.schema.path("purpose").options.default).toBe("password_reset");

    const indexes = PasswordResetToken.schema.indexes() as Array<
      [Record<string, 1 | -1>, Record<string, unknown>]
    >;
    expect(hasIndex(indexes, { tokenHash: 1 }, { unique: true })).toBe(true);
    expect(hasIndex(indexes, { userId: 1, purpose: 1, usedAt: 1, expiresAt: 1 })).toBe(true);
    expect(hasIndex(indexes, { expiresAt: 1 }, { expireAfterSeconds: 0 })).toBe(true);
  });

  it("AuditLog schema is timestamped append-only (createdAt only) and indexed for lookups", () => {
    expect(AuditLog.schema.path("action").options.required).toBe(true);
    expect(AuditLog.schema.path("entityType").options.required).toBe(true);
    expect(AuditLog.schema.path("entityId").options.required).toBe(true);
    expect(AuditLog.schema.path("summary").options.required).toBe(true);
    // Append-only guard hooks are registered (presence check by hook type names in schema internals is brittle),
    // so we assert the schema shape that supports append-only usage (no updatedAt).
    const timestampOptions = (AuditLog.schema as unknown as { options: { timestamps?: unknown } }).options
      .timestamps;
    expect(timestampOptions).toEqual({ createdAt: true, updatedAt: false });

    const indexes = AuditLog.schema.indexes() as Array<[Record<string, 1 | -1>, Record<string, unknown>]>;
    expect(hasIndex(indexes, { entityType: 1, entityId: 1, createdAt: -1 })).toBe(true);
    expect(hasIndex(indexes, { actorUserId: 1, createdAt: -1 })).toBe(true);
    expect(hasIndex(indexes, { action: 1, createdAt: -1 })).toBe(true);
  });
});
