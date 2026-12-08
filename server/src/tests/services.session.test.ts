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
  process.env.AUTH_RATE_LIMIT_MAX = "10";
};


const mockSystemLock = () => {
  vi.doMock("../modules/system/system-lock.model", () => ({
    SystemLock: {
      findOneAndUpdate: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ key: "user-auth-state:x", version: 1 }) }),
    },
  }));
};
const mockTx = () => {
  vi.doMock("../utils/mongo-transaction", () => ({
    runInTransaction: async (fn: (s: unknown) => Promise<unknown>) => fn({}),
    assertTransactionsSupported: async () => undefined,
  }));
};

beforeAll(() => setBaseEnv());
beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  setBaseEnv();
});

describe("SessionService (P3-C remediation)", () => {
  it("createSession stores only refresh token hash and creates family record", async () => {
    mockTx();
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { sessionService } = await import("../modules/sessions/session.service");
    const userId = new Types.ObjectId();

    const familyCreate = vi.spyOn(SessionFamily, "create").mockResolvedValue([{}] as never);
    const sessionCreate = vi.spyOn(AuthSession, "create").mockImplementation((docs: unknown) => {
      const doc = Array.isArray(docs) ? (docs[0] as Record<string, unknown>) : (docs as Record<string, unknown>);
      return Promise.resolve([
        { ...doc, _id: new Types.ObjectId(), toObject: () => ({ ...doc, _id: new Types.ObjectId() }) },
      ]) as never;
    });
    vi.spyOn(SessionFamily, "updateOne").mockReturnValue({ exec: vi.fn().mockResolvedValue({ matchedCount: 1 }) } as never);

    const result = await sessionService.createSession({ userId, role: "customer", ip: "127.0.0.1", userAgent: "vitest" });

    expect(result.tokens.refreshToken).toBeTruthy();
    expect(result.tokens.refreshTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(result.tokens.refreshTokenHash).not.toBe(result.tokens.refreshToken);
    expect(familyCreate).toHaveBeenCalledTimes(1);

    const payload = sessionCreate.mock.calls[0]?.[0] as Array<Record<string, unknown>>;
    expect(payload[0]?.refreshTokenHash).toBe(result.tokens.refreshTokenHash);
    expect(payload[0]).not.toHaveProperty("refreshToken");
  });

  it("validateActiveSession rejects when family is revoked (authoritative family state)", async () => {
    mockTx();
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { sessionService } = await import("../modules/sessions/session.service");
    const now = new Date("2026-03-17T00:00:00.000Z");

    vi.spyOn(AuthSession, "findOne").mockReturnValue({
      select: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          tokenFamilyId: "fam-1",
          revokedAt: null,
          expiresAt: new Date("2026-03-20T00:00:00.000Z"),
        }),
      }),
    } as never);
    vi.spyOn(SessionFamily, "findOne").mockReturnValue({
      lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ familyId: "fam-1", status: "revoked", revokedReason: "reuse_detected" }) }),
    } as never);
    const updateOne = vi.spyOn(AuthSession, "updateOne").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);

    await expect(sessionService.validateActiveSession("rt", now)).rejects.toMatchObject({ code: "SESSION_FAMILY_REVOKED" });
    expect(updateOne).toHaveBeenCalled(); // best-effort mark session revoked
  });

  it("rotateSession revokes family on replay and does not create replacement", async () => {
    mockTx();
    mockSystemLock();
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { sessionService } = await import("../modules/sessions/session.service");
    const now = new Date("2026-03-17T00:00:00.000Z");

    vi.spyOn(AuthSession, "findOne").mockReturnValue({
      select: vi.fn().mockReturnValue({
        session: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            _id: new Types.ObjectId(),
            userId: new Types.ObjectId(),
            tokenFamilyId: "fam-1",
            revokedAt: now,
            revokedReason: "rotation",
            replacedBySessionId: new Types.ObjectId(),
            expiresAt: new Date("2026-03-20T00:00:00.000Z"),
          }),
        }),
      }),
    } as never);
    vi.spyOn(SessionFamily, "findOne").mockReturnValue({
      session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ familyId: "fam-1", status: "active" }) }),
    } as never);
    const famUpdate = vi.spyOn(SessionFamily, "updateOne").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);
    const sessUpdateMany = vi.spyOn(AuthSession, "updateMany").mockReturnValue({ exec: vi.fn().mockResolvedValue({ modifiedCount: 2 }) } as never);
    const create = vi.spyOn(AuthSession, "create");

    await expect(sessionService.rotateSession({
      refreshToken: "replayed",
      now,
      validateUser: async () => ({ ok: false as const, reason: "account_missing" as const }),
    })).rejects.toMatchObject({
      code: "REFRESH_TOKEN_REUSE_DETECTED",
    });

    expect(famUpdate).toHaveBeenCalled();
    expect(sessUpdateMany).toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("rotateSession does not un-revoke old session on ambiguous failure (no compensation)", async () => {
    mockTx();
    mockSystemLock();
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { sessionService } = await import("../modules/sessions/session.service");
    const now = new Date("2026-03-17T00:00:00.000Z");
    const oldId = new Types.ObjectId();
    const userId = new Types.ObjectId();

    vi.spyOn(AuthSession, "findOne").mockReturnValue({
      select: vi.fn().mockReturnValue({
        session: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            _id: oldId,
            userId,
            tokenFamilyId: "fam-1",
            revokedAt: undefined,
            expiresAt: new Date("2026-03-20T00:00:00.000Z"),
          }),
        }),
      }),
    } as never);
    vi.spyOn(SessionFamily, "findOne").mockReturnValue({
      session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ familyId: "fam-1", status: "active" }) }),
    } as never);
    vi.spyOn(AuthSession, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: oldId, userId, tokenFamilyId: "fam-1" }) } as never);
    vi.spyOn(AuthSession, "create").mockRejectedValue(new Error("db down"));
    const updateOne = vi.spyOn(AuthSession, "updateOne").mockReturnValue({ exec: vi.fn().mockResolvedValue({}) } as never);

    await expect(sessionService.rotateSession({ refreshToken: "rt", now, validateUser: async () => ({ ok: true, user: { _id: String(userId), role: "customer", status: "active", tokenVersion: 0 } }) as never })).rejects.toThrow("db down");

    // No compensating $unset of revokedAt/revokedReason/rotatedAt should be issued.
    const unsetCalls = updateOne.mock.calls.filter((c) => JSON.stringify(c).includes("$unset"));
    expect(unsetCalls).toHaveLength(0);
  });

  it("createSession rejects attaching a new session to another user's family", async () => {
    mockTx();
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { sessionService } = await import("../modules/sessions/session.service");
    const userId = new Types.ObjectId();

    vi.spyOn(SessionFamily, "findOne").mockReturnValue({
      session: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            familyId: "fam-1",
            userId: new Types.ObjectId(),
            status: "active",
          }),
        }),
      }),
    } as never);

    await expect(
      sessionService.createSession({ userId, role: "customer", tokenFamilyId: "fam-1" }),
    ).rejects.toMatchObject({ code: "SESSION_FAMILY_USER_MISMATCH" });
  });

  it("rotateSession aborts when family is revoked during in-flight rotation (family gate)", async () => {
    mockTx();
    mockSystemLock();
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { sessionService } = await import("../modules/sessions/session.service");
    const now = new Date("2026-03-17T00:00:00.000Z");
    const oldId = new Types.ObjectId();
    const userId = new Types.ObjectId();

    vi.spyOn(AuthSession, "findOne").mockReturnValue({
      select: vi.fn().mockReturnValue({
        session: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            _id: oldId, userId, tokenFamilyId: "fam-1", revokedAt: undefined,
            expiresAt: new Date("2026-03-20T00:00:00.000Z"),
          }),
        }),
      }),
    } as never);
    vi.spyOn(SessionFamily, "findOne").mockReturnValue({
      session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ familyId: "fam-1", status: "active" }) }),
    } as never);
    vi.spyOn(AuthSession, "findOneAndUpdate").mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: oldId, userId, tokenFamilyId: "fam-1" }) } as never);
    vi.spyOn(AuthSession, "create").mockResolvedValue([{ _id: new Types.ObjectId(), toObject: () => ({ _id: new Types.ObjectId() }) }] as never);
    // Family gate fails (family revoked concurrently)
    vi.spyOn(SessionFamily, "updateOne").mockReturnValue({ exec: vi.fn().mockResolvedValue({ matchedCount: 0 }) } as never);

    await expect(sessionService.rotateSession({ refreshToken: "rt", now, validateUser: async () => ({ ok: true, user: { _id: String(userId), role: "customer", status: "active", tokenVersion: 0 } }) as never })).rejects.toMatchObject({
      code: "SESSION_FAMILY_REVOKED",
    });
  });

  it("revokeFamily marks the authoritative family record and all active sessions revoked", async () => {
    mockTx();
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { sessionService } = await import("../modules/sessions/session.service");
    const now = new Date("2026-03-17T00:00:00.000Z");

    const familyUpdate = vi.spyOn(SessionFamily, "updateOne").mockReturnValue({
      exec: vi.fn().mockResolvedValue({ matchedCount: 1 }),
    } as never);
    const sessionsUpdate = vi.spyOn(AuthSession, "updateMany").mockReturnValue({
      exec: vi.fn().mockResolvedValue({ modifiedCount: 2 }),
    } as never);

    const count = await sessionService.revokeFamily("fam-1", "logout", now);

    expect(count).toBe(2);
    expect(familyUpdate).toHaveBeenCalledWith(
      { familyId: "fam-1" },
      { $set: { status: "revoked", revokedAt: now, revokedReason: "logout" } },
      expect.objectContaining({ session: {} }),
    );
    expect(sessionsUpdate).toHaveBeenCalledWith(
      { tokenFamilyId: "fam-1", revokedAt: { $exists: false } },
      { $set: { revokedAt: now, revokedReason: "logout" } },
      expect.objectContaining({ session: {} }),
    );
  });

  it("rotateSession rejects when linking the replacement fails (transaction abort boundary)", async () => {
    mockTx();
    mockSystemLock();
    const { AuthSession } = await import("../modules/sessions/session.model");
    const { SessionFamily } = await import("../modules/sessions/session-family.model");
    const { sessionService } = await import("../modules/sessions/session.service");
    const now = new Date("2026-03-17T00:00:00.000Z");
    const oldId = new Types.ObjectId();
    const userId = new Types.ObjectId();

    vi.spyOn(AuthSession, "findOne").mockReturnValue({
      select: vi.fn().mockReturnValue({
        session: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            _id: oldId,
            userId,
            tokenFamilyId: "fam-1",
            revokedAt: undefined,
            expiresAt: new Date("2026-03-20T00:00:00.000Z"),
          }),
        }),
      }),
    } as never);
    vi.spyOn(SessionFamily, "findOne").mockReturnValue({
      session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ familyId: "fam-1", status: "active" }) }),
    } as never);
    vi.spyOn(AuthSession, "findOneAndUpdate").mockReturnValue({
      exec: vi.fn().mockResolvedValue({ _id: oldId, userId, tokenFamilyId: "fam-1" }),
    } as never);
    const replacementId = new Types.ObjectId();
    vi.spyOn(AuthSession, "create").mockResolvedValue([
      { _id: replacementId, toObject: () => ({ _id: replacementId }) },
    ] as never);
    vi.spyOn(SessionFamily, "updateOne").mockReturnValue({
      exec: vi.fn().mockResolvedValue({ matchedCount: 1 }),
    } as never);
    const linkUpdate = vi.spyOn(AuthSession, "updateOne").mockReturnValue({
      exec: vi.fn().mockRejectedValue(new Error("link failed")),
    } as never);

    await expect(sessionService.rotateSession({ refreshToken: "rt", now, validateUser: async () => ({ ok: true, user: { _id: String(userId), role: "customer", status: "active", tokenVersion: 0 } }) as never })).rejects.toThrow("link failed");
    expect(linkUpdate).toHaveBeenCalledWith(
      { _id: oldId },
      { $set: { replacedBySessionId: replacementId } },
      { session: {} },
    );
    // No compensation may un-revoke anything; the transaction boundary must roll back.
    const unsetCalls = linkUpdate.mock.calls.filter((c) => JSON.stringify(c).includes("$unset"));
    expect(unsetCalls).toHaveLength(0);
  });
});
