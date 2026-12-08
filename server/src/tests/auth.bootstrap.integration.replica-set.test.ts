import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const hasReplicaUri = Boolean(process.env.MONGO_REPLICA_URI);
const describeReplica = hasReplicaUri ? describe : describe.skip;

const setBaseEnv = () => {
  process.env.NODE_ENV = "test";
  process.env.PORT = "5000";
  process.env.MONGO_URI = process.env.MONGO_REPLICA_URI ?? "mongodb://127.0.0.1:27017/parcelpro_test";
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

const clearDb = async () => {
  if (mongoose.connection.readyState !== 1) return;
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    const collection = collections[key];
    if (collection) await collection.deleteMany({});
  }
};

describeReplica("P3-E bootstrap admin CLI (real MongoDB replica set)", () => {
  beforeAll(async () => {
    setBaseEnv();
    vi.resetModules();
    const { connectDatabase } = await import("../database/connect");
    await connectDatabase();
  });

  beforeEach(async () => {
    await clearDb();
  });

  afterAll(async () => {
    await clearDb();
    const { disconnectDatabase } = await import("../database/connect");
    await disconnectDatabase();
  });

  it("creates the first admin, hashes password, and never logs plaintext password", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { bootstrapAdmin } = await import("../scripts/bootstrap-admin");
      const { User } = await import("../modules/users/user.model");

      const result = await bootstrapAdmin({
        name: "First Admin",
        email: "FIRST.ADMIN@EXAMPLE.COM",
        password: "SuperSecret123!",
      });

      expect(result.email).toBe("first.admin@example.com");
      const user = await User.findOne({ email: "first.admin@example.com" }).select("+passwordHash").exec();
      expect(user).toBeTruthy();
      expect(user?.role).toBe("admin");
      expect(user?.status).toBe("active");
      expect(user?.passwordHash).toBeTruthy();
      expect(user?.passwordHash).not.toBe("SuperSecret123!");
      expect(String(user?.passwordHash)).toMatch(/^\$argon2id\$/);

      const allLogs = [...logSpy.mock.calls, ...errSpy.mock.calls].flat().map(String).join('\n');
      expect(allLogs).not.toContain("SuperSecret123!");
    } finally {
      logSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it("refuses duplicate bootstrap when active admin exists or email already exists", async () => {
    const { bootstrapAdmin } = await import("../scripts/bootstrap-admin");
    const { User } = await import("../modules/users/user.model");

    await bootstrapAdmin({ name: "First Admin", email: "admin@example.com", password: "SuperSecret123!" });
    const countAfterFirst = await User.countDocuments({ role: "admin" });
    expect(countAfterFirst).toBe(1);

    await expect(
      bootstrapAdmin({ name: "Second Admin", email: "another@example.com", password: "AnotherSecret123!" }),
    ).rejects.toThrow("BOOTSTRAP_REFUSED_ACTIVE_ADMIN_EXISTS");

    // Existing email also refused (even if no active admin case; simulate by creating non-admin email conflict)
    await User.deleteMany({ role: "admin" });
    await User.create({
      name: "Existing Customer",
      email: "taken@example.com",
      role: "customer",
      status: "active",
      passwordHash: "$argon2id$v=19$m=19456,t=2,p=1$VY7fpXw53ewqMLOc7Vk4xg$6Vq8r4Y0mB2kzRrKQqZp2VtJwN8nS4s4P3Y2M1A0bCk",
      authProviders: ["local"],
      isEmailVerified: true,
      mustChangePassword: false,
      failedLoginCount: 0,
      tokenVersion: 0,
    });
    await expect(
      bootstrapAdmin({ name: "Admin", email: "taken@example.com", password: "SuperSecret123!" }),
    ).rejects.toThrow("BOOTSTRAP_REFUSED_EMAIL_EXISTS");
  });

  it("rejects invalid input and does not create user", async () => {
    const { bootstrapAdmin } = await import("../scripts/bootstrap-admin");
    const { User } = await import("../modules/users/user.model");

    await expect(
      bootstrapAdmin({ name: "A", email: "bad", password: "short" }),
    ).rejects.toThrow();

    expect(await User.countDocuments({})).toBe(0);
  });
});
