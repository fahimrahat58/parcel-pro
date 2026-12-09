import { type ClientSession, Types } from "mongoose";
import { AUTH_CONSTANTS } from "../../constants/auth";
import { env } from "../../config";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { assertValidObjectId } from "../../utils/object-id";
import { generateOpaqueToken, sha256 } from "../../utils/security";
import { runInTransaction } from "../../utils/mongo-transaction";
import { AuthSession } from "./session.model";
import { SessionFamily } from "./session-family.model";
import type { IAuthSession } from "./session.interface";
import type { SessionRevokeReason } from "./session.constant";
import { SystemLock } from "../system/system-lock.model";

export interface CreateSessionInput {
  userId: string | Types.ObjectId;
  role: import("../../constants/auth").UserRole;
  ip?: string;
  userAgent?: string;
  now?: Date;
  expiresAt?: Date;
  tokenFamilyId?: string; // if omitted, a new family is created
  session?: ClientSession; // internal/txn use
}

export interface SessionTokens {
  refreshToken: string;
  refreshTokenHash: string;
  csrfToken: string;
  csrfTokenHash: string;
  expiresAt: Date;
  tokenFamilyId: string;
}

export interface CreatedSessionResult {
  session: IAuthSession & { _id: Types.ObjectId };
  tokens: SessionTokens;
}

export type RotateSessionValidationResult =
  | { ok: true; user: import("../users/user.service").SafeUserRecord }
  | { ok: false; reason: "suspended" | "deactivated" | "account_missing" }
  | { ok: false; reason: "app_error"; error: AppError };

type RotateSessionOutcome =
  | { ok: true; result: CreatedSessionResult & { user: import("../users/user.service").SafeUserRecord } }
  | { ok: false; code: "SESSION_FAMILY_REVOKED" | "REFRESH_TOKEN_REUSE_DETECTED" | "ACCOUNT_NOT_ACTIVE" | "INVALID_CREDENTIALS" }
  | { ok: false; code: "APP_ERROR"; error: AppError };

export interface RotateSessionInput {
  refreshToken: string;
  ip?: string;
  userAgent?: string;
  now?: Date;
  expiresAt?: Date;
  // Required: user eligibility is validated INSIDE the rotation transaction
  // (after per-user lock + atomic session claim, before replacement issuance).
  // This prevents a usable replacement from surviving concurrent
  // suspension/deactivation or being issued for a missing/inactive/wrong-role user.
  validateUser: (input: {
    userId: Types.ObjectId;
    session: ClientSession;
    sessionRole: import("../../constants/auth").UserRole;
  }) => Promise<RotateSessionValidationResult>;
}

export interface RevokeSessionInput {
  sessionId: string | Types.ObjectId;
  reason: SessionRevokeReason;
  now?: Date;
}

const toObjectId = (id: string | Types.ObjectId, field = "id"): Types.ObjectId =>
  typeof id === "string" ? assertValidObjectId(id, field) : id;

const createTokenBundle = (expiresAt: Date, tokenFamilyId: string): SessionTokens => {
  const refreshToken = generateOpaqueToken(AUTH_CONSTANTS.refreshTokenBytes);
  const csrfToken = generateOpaqueToken(AUTH_CONSTANTS.csrfTokenBytes);
  return {
    refreshToken,
    refreshTokenHash: sha256(refreshToken),
    csrfToken,
    csrfTokenHash: sha256(csrfToken),
    expiresAt,
    tokenFamilyId,
  };
};

const isExpired = (expiresAt: Date, now: Date): boolean => expiresAt.getTime() <= now.getTime();

const defaultExpiry = (now: Date): Date =>
  new Date(now.getTime() + env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000);

const USER_REFRESH_LOCK_PREFIX = "user-auth-state:";

export class SessionService {
  private async acquireUserRefreshLock(userId: Types.ObjectId, session: ClientSession): Promise<void> {
    const key = USER_REFRESH_LOCK_PREFIX + String(userId);
    // Atomic upsert inside the transaction so concurrent refresh/status-change
    // operations serialize on the same per-user lock document (real write conflict).
    const lock = await SystemLock.findOneAndUpdate(
      { key },
      { $inc: { version: 1 }, $setOnInsert: { key } },
      { new: true, upsert: true, session },
    ).exec();
    if (!lock) {
      throw new AppError("Account state lock missing", HTTP_STATUS.SERVICE_UNAVAILABLE, { code: "AUTH_STATE_LOCK_MISSING" });
    }
  }

  // Used by user status changes to serialize against in-flight refresh rotation.
  async acquireUserAuthStateLock(userId: Types.ObjectId, session: ClientSession): Promise<void> {
    await this.acquireUserRefreshLock(userId, session);
  }
  async createSession(input: CreateSessionInput): Promise<CreatedSessionResult> {
    const now = input.now ?? new Date();
    const expiresAt = input.expiresAt ?? defaultExpiry(now);
    const userId = toObjectId(input.userId, "userId");

    const run = async (session: ClientSession): Promise<CreatedSessionResult> => {
      let tokenFamilyId = input.tokenFamilyId;

      if (tokenFamilyId) {
        const family = await SessionFamily.findOne({ familyId: tokenFamilyId }).session(session).lean().exec();
        if (!family) {
          throw new AppError("Session family not found", HTTP_STATUS.UNAUTHORIZED, {
            code: "SESSION_FAMILY_NOT_FOUND",
          });
        }
        if (family.status !== "active") {
          throw new AppError("Session family is revoked", HTTP_STATUS.UNAUTHORIZED, {
            code: "SESSION_FAMILY_REVOKED",
          });
        }
        // Prevent cross-user family attachment (defense in depth).
        if (String(family.userId) !== String(userId)) {
          throw new AppError("Session family does not belong to this user", HTTP_STATUS.UNAUTHORIZED, {
            code: "SESSION_FAMILY_USER_MISMATCH",
          });
        }
      } else {
        tokenFamilyId = generateOpaqueToken(16);
        await SessionFamily.create(
          [
            {
              familyId: tokenFamilyId,
              userId,
              status: "active",
              lastUsedAt: now,
            },
          ],
          { session },
        );
      }

      const tokens = createTokenBundle(expiresAt, tokenFamilyId);
      const [doc] = await AuthSession.create(
        [
          {
            userId,
            role: input.role,
            refreshTokenHash: tokens.refreshTokenHash,
            csrfTokenHash: tokens.csrfTokenHash,
            tokenFamilyId,
            expiresAt,
            lastUsedAt: now,
            ...(input.ip ? { ip: input.ip } : {}),
            ...(input.userAgent ? { userAgent: input.userAgent } : {}),
          },
        ],
        { session },
      );
      if (!doc) {
        throw new AppError("Failed to create session", HTTP_STATUS.INTERNAL_SERVER_ERROR, {
          code: "SESSION_CREATE_FAILED",
        });
      }

      // Authoritative family gate: session is only valid when family is active.
      const familyUpdate = await SessionFamily.updateOne(
        { familyId: tokenFamilyId, status: "active" },
        { $set: { currentSessionId: doc._id, lastUsedAt: now } },
        { session },
      ).exec();
      if (familyUpdate.matchedCount < 1) {
        throw new AppError("Session family is revoked", HTTP_STATUS.UNAUTHORIZED, {
          code: "SESSION_FAMILY_REVOKED",
        });
      }

      return {
        session: doc.toObject() as IAuthSession & { _id: Types.ObjectId },
        tokens,
      };
    };

    if (input.session) {
      // Caller-managed transaction context.
      return run(input.session);
    }
    return runInTransaction(run);
  }

  async getSessionByRefreshToken(refreshToken: string) {
    const refreshTokenHash = sha256(refreshToken);
    return AuthSession.findOne({ refreshTokenHash }).select("+refreshTokenHash +csrfTokenHash").exec();
  }

  async validateActiveSession(refreshToken: string, now = new Date()) {
    const session = await this.getSessionByRefreshToken(refreshToken);
    if (!session) {
      throw new AppError("Invalid session", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_INVALID" });
    }
    if (session.revokedAt) {
      throw new AppError("Session has been revoked", HTTP_STATUS.UNAUTHORIZED, {
        code: "SESSION_REVOKED",
      });
    }
    if (isExpired(session.expiresAt, now)) {
      throw new AppError("Session has expired", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_EXPIRED" });
    }

    const family = await SessionFamily.findOne({ familyId: session.tokenFamilyId }).lean().exec();
    if (!family || family.status !== "active") {
      // Authoritative family revocation: fail-safe. Never reactivate; best-effort mark this session revoked.
      if (!session.revokedAt) {
        await AuthSession.updateOne(
          { _id: session._id, revokedAt: { $exists: false } },
          { $set: { revokedAt: now, revokedReason: family?.revokedReason ?? "reuse_detected" } },
        ).exec();
      }
      throw new AppError("Session family is revoked", HTTP_STATUS.UNAUTHORIZED, {
        code: "SESSION_FAMILY_REVOKED",
      });
    }

    return session;
  }

  async validateActiveSessionById(
    sessionId: string,
    userId: string | Types.ObjectId,
    now = new Date(),
  ) {
    if (!Types.ObjectId.isValid(sessionId)) {
      throw new AppError("Invalid session", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_INVALID" });
    }

    const sid = new Types.ObjectId(sessionId);
    const uid = toObjectId(userId, "userId");
    const session = await AuthSession.findById(sid).exec();
    if (!session) {
      throw new AppError("Invalid session", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_INVALID" });
    }

    if (String(session.userId) !== String(uid)) {
      // Do not leak cross-user session existence.
      throw new AppError("Invalid session", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_INVALID" });
    }

    if (session.revokedAt) {
      throw new AppError("Session has been revoked", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_REVOKED" });
    }
    if (isExpired(session.expiresAt, now)) {
      throw new AppError("Session has expired", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_EXPIRED" });
    }

    const family = await SessionFamily.findOne({ familyId: session.tokenFamilyId }).lean().exec();
    if (!family || family.status !== "active") {
      if (!session.revokedAt) {
        await AuthSession.updateOne(
          { _id: session._id, revokedAt: { $exists: false } },
          { $set: { revokedAt: now, revokedReason: family?.revokedReason ?? "reuse_detected" } },
        ).exec();
      }
      throw new AppError("Session family is revoked", HTTP_STATUS.UNAUTHORIZED, {
        code: "SESSION_FAMILY_REVOKED",
      });
    }

    if (String(family.userId) !== String(uid)) {
      throw new AppError("Invalid session", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_INVALID" });
    }

    return session;
  }

  async rotateSession(input: RotateSessionInput): Promise<CreatedSessionResult & { user: import("../users/user.service").SafeUserRecord }> {
    const now = input.now ?? new Date();
    const presentedHash = sha256(input.refreshToken);
    const expiresAt = input.expiresAt ?? defaultExpiry(now);

    return runInTransaction(async (session): Promise<RotateSessionOutcome> => {
      const existing = await AuthSession.findOne({ refreshTokenHash: presentedHash })
        .select("+refreshTokenHash +csrfTokenHash")
        .session(session)
        .exec();

      if (!existing) {
        throw new AppError("Invalid or expired session", HTTP_STATUS.UNAUTHORIZED, {
          code: "SESSION_INVALID",
        });
      }

      // Serialize refresh against account-status changes for the same user.
      // updateAccountStatus takes this lock inside its own transaction; taking it
      // here makes refresh<->suspension/deactivation a real write conflict (no TOCTOU).
      await this.acquireUserRefreshLock(existing.userId, session);

      const family = await SessionFamily.findOne({ familyId: existing.tokenFamilyId }).session(session).exec();
      if (!family) {
        await this.revokeFamilyInTransaction(existing.tokenFamilyId, "reuse_detected", now, session, existing.userId);
        return { ok: false, code: "SESSION_FAMILY_REVOKED" };
      }

      const isReplay =
        Boolean(existing.revokedAt) || Boolean(existing.rotatedAt) || Boolean(existing.replacedBySessionId);

      if (family.status !== "active" || isReplay) {
        await this.revokeFamilyInTransaction(existing.tokenFamilyId, "reuse_detected", now, session, existing.userId);
        return { ok: false, code: "REFRESH_TOKEN_REUSE_DETECTED" };
      }

      if (isExpired(existing.expiresAt, now)) {
        throw new AppError("Session has expired", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_EXPIRED" });
      }

      // Atomic claim of the presented active session record within transaction.
      const claimed = await AuthSession.findOneAndUpdate(
        {
          _id: existing._id,
          refreshTokenHash: presentedHash,
          revokedAt: { $exists: false },
          expiresAt: { $gt: now },
        },
        {
          $set: {
            revokedAt: now,
            revokedReason: "rotation",
            rotatedAt: now,
            lastUsedAt: now,
          },
        },
        { new: false, session },
      ).exec();

      if (!claimed) {
        await this.revokeFamilyInTransaction(existing.tokenFamilyId, "reuse_detected", now, session, existing.userId);
        return { ok: false, code: "REFRESH_TOKEN_REUSE_DETECTED" };
      }

      // Validate user eligibility INSIDE the transaction, after lock + claim.
      // Mandatory: never issue a replacement without in-transaction validation.
      // On failure: revoke family (commit via sentinel) and never issue replacement.
      if (typeof input.validateUser !== "function") {
        throw new AppError("Session rotation validation is required", HTTP_STATUS.INTERNAL_SERVER_ERROR, {
          code: "SESSION_ROTATION_VALIDATION_REQUIRED",
        });
      }
      const validation = await input.validateUser({ userId: claimed.userId, session, sessionRole: claimed.role });
      if (!validation.ok) {
        const revokeReason: SessionRevokeReason =
          validation.reason === "suspended" ? "suspended" : validation.reason === "deactivated" ? "deactivated" : "admin_action";
        await this.revokeFamilyInTransaction(claimed.tokenFamilyId, revokeReason, now, session, claimed.userId);
        if (validation.reason === "app_error") {
          return { ok: false, code: "APP_ERROR", error: validation.error };
        }
        return { ok: false, code: validation.reason === "account_missing" ? "INVALID_CREDENTIALS" : "ACCOUNT_NOT_ACTIVE" };
      }

      const tokens = createTokenBundle(expiresAt, claimed.tokenFamilyId);
      const [replacement] = await AuthSession.create(
        [
          {
            userId: claimed.userId,
            // Role is bound to the validated, current user state (no stale role carryover).
            role: validation.user.role,
            refreshTokenHash: tokens.refreshTokenHash,
            csrfTokenHash: tokens.csrfTokenHash,
            tokenFamilyId: claimed.tokenFamilyId,
            expiresAt,
            lastUsedAt: now,
            ...(input.ip ? { ip: input.ip } : {}),
            ...(input.userAgent ? { userAgent: input.userAgent } : {}),
          },
        ],
        { session },
      );
      if (!replacement) {
        throw new AppError("Failed to create rotated session", HTTP_STATUS.INTERNAL_SERVER_ERROR, { code: "SESSION_ROTATION_CREATE_FAILED" });
      }

      const familyGate = await SessionFamily.updateOne(
        { familyId: claimed.tokenFamilyId, status: "active" },
        { $set: { currentSessionId: replacement._id, lastUsedAt: now } },
        { session },
      ).exec();
      if (familyGate.matchedCount < 1) {
        throw new AppError("Session family is revoked", HTTP_STATUS.UNAUTHORIZED, { code: "SESSION_FAMILY_REVOKED" });
      }

      await AuthSession.updateOne({ _id: claimed._id }, { $set: { replacedBySessionId: replacement._id } }, { session }).exec();

      return { ok: true, result: { session: replacement.toObject() as IAuthSession & { _id: Types.ObjectId }, tokens, user: validation.user } };
    }).then((outcome) => {
      if (!outcome.ok) {
        if (outcome.code === "APP_ERROR") {
          throw outcome.error;
        }
        if (outcome.code === "ACCOUNT_NOT_ACTIVE") {
          throw new AppError("Account is not active", HTTP_STATUS.FORBIDDEN, { code: "ACCOUNT_NOT_ACTIVE" });
        }
        if (outcome.code === "INVALID_CREDENTIALS") {
          throw new AppError("Invalid email or password", HTTP_STATUS.UNAUTHORIZED, { code: "INVALID_CREDENTIALS" });
        }
        const message = outcome.code === "SESSION_FAMILY_REVOKED" ? "Session family is revoked" : "Refresh token reuse detected";
        throw new AppError(message, HTTP_STATUS.UNAUTHORIZED, { code: outcome.code });
      }
      return outcome.result;
    });
  }

  async revokeSession(input: RevokeSessionInput): Promise<boolean> {
    const now = input.now ?? new Date();
    const sessionId = toObjectId(input.sessionId, "sessionId");
    return runInTransaction(async (tx) => {
      const target = await AuthSession.findById(sessionId).session(tx).exec();
      if (!target) return false;
      await this.revokeFamilyInTransaction(target.tokenFamilyId, input.reason, now, tx, target.userId);
      return true;
    });
  }

  async revokeAllActiveSessionsForUser(
    userId: string | Types.ObjectId,
    reason: SessionRevokeReason,
    now = new Date(),
    session?: ClientSession,
  ): Promise<number> {
    const uid = toObjectId(userId, "userId");

    const run = async (tx: ClientSession): Promise<number> => {
      await SessionFamily.updateMany(
        { userId: uid, status: "active" },
        { $set: { status: "revoked", revokedAt: now, revokedReason: reason } },
        { session: tx },
      ).exec();
      const res = await AuthSession.updateMany(
        { userId: uid, revokedAt: { $exists: false } },
        { $set: { revokedAt: now, revokedReason: reason } },
        { session: tx },
      ).exec();
      return res.modifiedCount;
    };

    if (session) {
      return run(session);
    }

    return runInTransaction(run);
  }

  async revokeFamily(tokenFamilyId: string, reason: SessionRevokeReason, now = new Date()): Promise<number> {
    return runInTransaction(async (tx) => this.revokeFamilyInTransaction(tokenFamilyId, reason, now, tx));
  }

  private async revokeFamilyInTransaction(
    tokenFamilyId: string,
    reason: SessionRevokeReason,
    now: Date,
    session: ClientSession,
    fallbackUserId?: Types.ObjectId,
  ): Promise<number> {
    // Authoritative family revocation (idempotent). Create a revoked family record if missing
    // and a user association is known, so future validation cannot fall back to "active".
    const familyUpdate: Record<string, unknown> = {
      $set: { status: "revoked", revokedAt: now, revokedReason: reason },
    };
    if (fallbackUserId) {
      familyUpdate.$setOnInsert = { familyId: tokenFamilyId, userId: fallbackUserId };
    }
    await SessionFamily.updateOne({ familyId: tokenFamilyId }, familyUpdate, {
      session,
      upsert: Boolean(fallbackUserId),
    }).exec();

    // Revoke all sessions in family, including any concurrently created ones visible in this txn.
    const res = await AuthSession.updateMany(
      { tokenFamilyId, revokedAt: { $exists: false } },
      { $set: { revokedAt: now, revokedReason: reason } },
      { session },
    ).exec();
    return res.modifiedCount;
  }

  async revokeByRefreshToken(refreshToken: string, reason: SessionRevokeReason, now = new Date()): Promise<boolean> {
    const refreshTokenHash = sha256(refreshToken);
    return runInTransaction(async (tx) => {
      const existing = await AuthSession.findOne({ refreshTokenHash }).session(tx).exec();
      if (!existing) return false;
      await this.revokeFamilyInTransaction(existing.tokenFamilyId, reason, now, tx, existing.userId);
      return true;
    });
  }
}

export const sessionService = new SessionService();
