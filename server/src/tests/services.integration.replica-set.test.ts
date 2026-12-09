import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";

/**
 * Real MongoDB integration tests for transaction/concurrency guarantees.
 *
 * These REQUIRE a replica set (or mongos): MongoDB multi-document transactions
 * are not available on standalone servers. Point MONGO_REPLICA_URI at a
 * disposable test replica set to enable them, e.g.:
 *
 *   MONGO_REPLICA_URI="mongodb://127.0.0.1:27017/parcelpro_concurrency_test?replicaSet=rs0" npm test
 *
 * Without that variable the suite is skipped. Mocked unit tests alone do NOT
 * prove real concurrency safety.
 */
const replicaUri = process.env.MONGO_REPLICA_URI;
const describeReplica = replicaUri ? describe : describe.skip;

const setBaseEnv = () => {
  process.env.NODE_ENV = "test";
  process.env.PORT = "5000";
  process.env.MONGO_URI = replicaUri ?? "mongodb://127.0.0.1:27017/parcelpro_test";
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

const uniqueEmail = (prefix: string) => `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2)}@example.test`;
// Non-secret fixture value: the User schema requires a local credential marker.
const TEST_FIXTURE_PASSWORD_HASH = "test-fixture-password-hash";

describeReplica("P3-C concurrency (real MongoDB replica set)", () => {
  beforeAll(async () => {
    setBaseEnv();
    await mongoose.connect(replicaUri as string);

    // This suite must point at a disposable test database. Refuse to run (and
    // refuse to drop) anything whose name does not clearly identify it as test.
    if (!/test/i.test(mongoose.connection.name)) {
      throw new Error(
        `MONGO_REPLICA_URI must target a disposable test database (database name containing "test"); got "${mongoose.connection.name}"`,
      );
    }
    await mongoose.connection.dropDatabase();

    // Compile models and make sure every required index (unique family id,
    // unique refresh-token hash, unique system-lock key, etc.) exists BEFORE
    // any concurrency test runs.
    const [{ User }, { AuthSession }, { SessionFamily }, { SystemLock }] = await Promise.all([
      import("../modules/users/user.model"),
      import("../modules/sessions/session.model"),
      import("../modules/sessions/session-family.model"),
      import("../modules/system/system-lock.model"),
    ]);
    await Promise.all([User.init(), AuthSession.init(), SessionFamily.init(), SystemLock.init()]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  });

  it(
    "creates all required unique indexes before concurrency tests run",
    async () => {
      const { User } = await import("../modules/users/user.model");
      const { AuthSession } = await import("../modules/sessions/session.model");
      const { SessionFamily } = await import("../modules/sessions/session-family.model");
      const { SystemLock } = await import("../modules/system/system-lock.model");

      const requireUniqueIndex = async (
        model: { collection: { indexes: () => Promise<Array<{ name?: string; unique?: boolean }>> } },
        name: string,
      ) => {
        const indexes = await model.collection.indexes();
        const index = indexes.find((candidate) => candidate.name === name);
        expect(index, `missing index ${name}`).toBeDefined();
        expect(index?.unique, `index ${name} must be unique`).toBe(true);
      };

      await requireUniqueIndex(User, "uniq_users_email");
      await requireUniqueIndex(AuthSession, "uniq_auth_sessions_refresh_hash");
      await requireUniqueIndex(SessionFamily, "uniq_session_families_family_id");
      await requireUniqueIndex(SystemLock, "uniq_system_locks_key");
    },
    30_000,
  );

  it(
    "family revocation makes every session (including a replacement) unusable",
    async () => {
      const { SessionFamily } = await import("../modules/sessions/session-family.model");
      const { sessionService } = await import("../modules/sessions/session.service");
      const { User } = await import("../modules/users/user.model");

      const user = await User.create({
        name: "Family Test",
        email: uniqueEmail("family"),
        role: "customer",
        status: "active",
        passwordHash: TEST_FIXTURE_PASSWORD_HASH,
        authProviders: ["local"],
        isEmailVerified: true,
        failedLoginCount: 0,
        mustChangePassword: false,
        tokenVersion: 0,
      });

      const created = await sessionService.createSession({ userId: user._id, role: "customer" });
      const familyId = created.tokens.tokenFamilyId;

      await expect(sessionService.validateActiveSession(created.tokens.refreshToken)).resolves.toBeTruthy();

      await sessionService.revokeFamily(familyId, "logout");

      const family = await SessionFamily.findOne({ familyId }).lean().exec();
      expect(family?.status).toBe("revoked");

      await expect(sessionService.validateActiveSession(created.tokens.refreshToken)).rejects.toMatchObject({
        code: expect.stringMatching(/SESSION_REVOKED|SESSION_FAMILY_REVOKED/),
      });
    },
    30_000,
  );

  it(
    "concurrent rotation of the same refresh token yields at most one usable successor",
    async () => {
      const { AuthSession } = await import("../modules/sessions/session.model");
      const { sessionService } = await import("../modules/sessions/session.service");
      const { User } = await import("../modules/users/user.model");

      const user = await User.create({
        name: "Rotate Test",
        email: uniqueEmail("rotate"),
        role: "customer",
        status: "active",
        passwordHash: TEST_FIXTURE_PASSWORD_HASH,
        authProviders: ["local"],
        isEmailVerified: true,
        failedLoginCount: 0,
        mustChangePassword: false,
        tokenVersion: 0,
      });

      const created = await sessionService.createSession({ userId: user._id, role: "customer" });
      const token = created.tokens.refreshToken;

      const validateUser = async ({ userId }: { userId: import("mongoose").Types.ObjectId }) => {
        const { userService } = await import("../modules/users/user.service");
        const u = await userService.findById(userId);
        if (!u || u.status !== "active") return { ok: false as const, reason: "account_missing" as const };
        return { ok: true as const, user: u };
      };
      const results = await Promise.allSettled([
        sessionService.rotateSession({ refreshToken: token, validateUser }),
        sessionService.rotateSession({ refreshToken: token, validateUser }),
      ]);

      const successes = results.filter((r) => r.status === "fulfilled");
      expect(successes.length).toBeLessThanOrEqual(1);

      let usableSuccessors = 0;
      for (const success of successes) {
        if (success.status !== "fulfilled") continue;
        try {
          await sessionService.validateActiveSession(success.value.tokens.refreshToken);
          usableSuccessors += 1;
        } catch {
          // Expected: concurrent replay revokes the family, invalidating successors.
        }
      }
      expect(usableSuccessors).toBeLessThanOrEqual(1);

      const activeInFamily = await AuthSession.countDocuments({
        tokenFamilyId: created.tokens.tokenFamilyId,
        revokedAt: { $exists: false },
      });
      // If replay was detected, the family is revoked and no session remains active.
      if (usableSuccessors === 0) {
        expect(activeInFamily).toBe(0);
      }
    },
    30_000,
  );

  it(
    "family revocation racing with rotation leaves no active session",
    async () => {
      const { AuthSession } = await import("../modules/sessions/session.model");
      const { sessionService } = await import("../modules/sessions/session.service");
      const { User } = await import("../modules/users/user.model");

      const user = await User.create({
        name: "Race Test",
        email: uniqueEmail("race"),
        role: "customer",
        status: "active",
        passwordHash: TEST_FIXTURE_PASSWORD_HASH,
        authProviders: ["local"],
        isEmailVerified: true,
        failedLoginCount: 0,
        mustChangePassword: false,
        tokenVersion: 0,
      });

      const created = await sessionService.createSession({ userId: user._id, role: "customer" });
      const familyId = created.tokens.tokenFamilyId;

      const validateUser = async ({ userId }: { userId: import("mongoose").Types.ObjectId }) => {
        const { userService } = await import("../modules/users/user.service");
        const u = await userService.findById(userId);
        if (!u || u.status !== "active") return { ok: false as const, reason: "account_missing" as const };
        return { ok: true as const, user: u };
      };
      await Promise.allSettled([
        sessionService.rotateSession({ refreshToken: created.tokens.refreshToken, validateUser }),
        sessionService.revokeFamily(familyId, "reuse_detected"),
      ]);

      const activeInFamily = await AuthSession.countDocuments({
        tokenFamilyId: familyId,
        revokedAt: { $exists: false },
      });
      expect(activeInFamily).toBe(0);

      await expect(sessionService.validateActiveSession(created.tokens.refreshToken)).rejects.toBeTruthy();
    },
    30_000,
  );

  it(
    "refresh-token replay racing with legitimate rotation revokes the whole family",
    async () => {
      const { AuthSession } = await import("../modules/sessions/session.model");
      const { SessionFamily } = await import("../modules/sessions/session-family.model");
      const { sessionService } = await import("../modules/sessions/session.service");
      const { User } = await import("../modules/users/user.model");

      const user = await User.create({
        name: "Replay Test",
        email: uniqueEmail("replay"),
        role: "customer",
        status: "active",
        passwordHash: TEST_FIXTURE_PASSWORD_HASH,
        authProviders: ["local"],
        isEmailVerified: true,
        failedLoginCount: 0,
        mustChangePassword: false,
        tokenVersion: 0,
      });

      const created = await sessionService.createSession({ userId: user._id, role: "customer" });
      const familyId = created.tokens.tokenFamilyId;
      const oldToken = created.tokens.refreshToken;

      // Legitimate rotation first; oldToken is now a rotated (replayed) token.
      const validateUser = async ({ userId }: { userId: import("mongoose").Types.ObjectId }) => {
        const { userService } = await import("../modules/users/user.service");
        const u = await userService.findById(userId);
        if (!u || u.status !== "active") return { ok: false as const, reason: "account_missing" as const };
        return { ok: true as const, user: u };
      };
      const rotated = await sessionService.rotateSession({ refreshToken: oldToken, validateUser });
      const currentToken = rotated.tokens.refreshToken;

      const results = await Promise.allSettled([
        sessionService.rotateSession({ refreshToken: oldToken, validateUser }),
        sessionService.rotateSession({ refreshToken: currentToken, validateUser }),
      ]);

      // The replay must always be rejected.
      expect(results[0].status).toBe("rejected");
      if (results[0].status === "rejected") {
        expect(results[0].reason).toMatchObject({ code: "REFRESH_TOKEN_REUSE_DETECTED" });
      }

      // Whatever the interleaving, reuse permanently revokes the family and
      // every session in it (including any successor the other call produced).
      const family = await SessionFamily.findOne({ familyId }).lean().exec();
      expect(family?.status).toBe("revoked");

      await expect(sessionService.validateActiveSession(oldToken)).rejects.toBeTruthy();
      await expect(sessionService.validateActiveSession(currentToken)).rejects.toBeTruthy();

      const activeInFamily = await AuthSession.countDocuments({
        tokenFamilyId: familyId,
        revokedAt: { $exists: false },
      });
      expect(activeInFamily).toBe(0);
    },
    30_000,
  );

  it(
    "concurrent demotion of two active admins leaves at least one active admin",
    async () => {
      const { User } = await import("../modules/users/user.model");
      const { userService } = await import("../modules/users/user.service");

      const makeAdmin = () =>
        User.create({
          name: "Admin",
          email: uniqueEmail("admin"),
          role: "admin",
          status: "active",
          passwordHash: TEST_FIXTURE_PASSWORD_HASH,
          authProviders: ["local"],
          isEmailVerified: true,
          failedLoginCount: 0,
          mustChangePassword: false,
          tokenVersion: 0,
        });

      const [adminA, adminB] = await Promise.all([makeAdmin(), makeAdmin()]);

      const results = await Promise.allSettled([
        userService.updateAccountStatus(adminA._id, "suspended"),
        userService.updateAccountStatus(adminB._id, "suspended"),
      ]);

      const activeAdmins = await User.countDocuments({ role: "admin", status: "active" });
      expect(activeAdmins).toBeGreaterThanOrEqual(1);

      const rejected = results.filter((r) => r.status === "rejected");
      expect(rejected.length).toBeGreaterThanOrEqual(1);
      expect(rejected[0]).toMatchObject({
        reason: expect.objectContaining({ code: "LAST_ACTIVE_ADMIN" }),
      });

      await User.deleteMany({ _id: { $in: [adminA._id, adminB._id] } });
    },
    30_000,
  );

  it(
    "failed transaction rolls back session/family writes completely",
    async () => {
      const { AuthSession } = await import("../modules/sessions/session.model");
      const { SessionFamily } = await import("../modules/sessions/session-family.model");
      const { runInTransaction } = await import("../utils/mongo-transaction");
      const { User } = await import("../modules/users/user.model");

      const user = await User.create({
        name: "Rollback Test",
        email: uniqueEmail("rollback"),
        role: "customer",
        status: "active",
        passwordHash: TEST_FIXTURE_PASSWORD_HASH,
        authProviders: ["local"],
        isEmailVerified: true,
        failedLoginCount: 0,
        mustChangePassword: false,
        tokenVersion: 0,
      });

      const familyId = `rollback-${new mongoose.Types.ObjectId().toString()}`;
      await expect(
        runInTransaction(async (session) => {
          await SessionFamily.create([{ familyId, userId: user._id, status: "active" }], { session });
          await AuthSession.create(
            [
              {
                userId: user._id,
                role: "customer",
                refreshTokenHash: "a".repeat(64),
                tokenFamilyId: familyId,
                expiresAt: new Date(Date.now() + 60_000),
              },
            ],
            { session },
          );
          throw new Error("forced rollback");
        }),
      ).rejects.toThrow("forced rollback");

      expect(await SessionFamily.countDocuments({ familyId })).toBe(0);
      expect(await AuthSession.countDocuments({ tokenFamilyId: familyId })).toBe(0);
    },
    30_000,
  );
});

