import type { ClientSession } from "mongoose";
import { HTTP_STATUS } from "../../constants/http-status";
import { AppError } from "../../errors/AppError";
import { safeTokenEquals } from "../../utils/crypto";
import { signAccessToken, getAccessTokenExpiresInSeconds } from "../../utils/jwt";
import { hashPassword, verifyPassword } from "../../utils/password";
import { sha256 } from "../../utils/security";
import { runInTransaction } from "../../utils/mongo-transaction";
import { auditLogService } from "../audit/audit-log.service";
import { sessionService } from "../sessions/session.service";
import { userService, type SafeUserRecord } from "../users/user.service";
import {
  ACCOUNT_NOT_ACTIVE_MESSAGE,
  AUTH_AUDIT_ACTIONS,
  INVALID_CREDENTIALS_MESSAGE,
} from "./auth.constant";
import { toCustomerProfile, type CustomerProfile } from "./auth.serializer";
import type { LoginInput, RegisterInput } from "./auth.validation";

export interface AuthRequestContext {
  ip?: string;
  userAgent?: string;
}

export interface AuthTokensResult {
  accessToken: string;
  expiresInSeconds: number;
  user: CustomerProfile;
  refreshToken: string;
  csrfToken: string;
}

const invalidCredentials = (): AppError =>
  new AppError(INVALID_CREDENTIALS_MESSAGE, HTTP_STATUS.UNAUTHORIZED, {
    code: "INVALID_CREDENTIALS",
  });

const accountNotActive = (): AppError =>
  new AppError(ACCOUNT_NOT_ACTIVE_MESSAGE, HTTP_STATUS.FORBIDDEN, {
    code: "ACCOUNT_NOT_ACTIVE",
  });

const isDuplicateKeyError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: number }).code;
  return code === 11000 || code === 11001;
};

const buildAuthContext = (context: AuthRequestContext): { ip?: string; userAgent?: string } => {
  const out: { ip?: string; userAgent?: string } = {};
  if (context.ip) out.ip = context.ip;
  if (context.userAgent) out.userAgent = context.userAgent;
  return out;
};

export class AuthService {
  async register(input: RegisterInput, context: AuthRequestContext): Promise<void> {
    // Hash before attempting the insert (and before any duplicate check) so
    // duplicate and successful registrations take comparable time.
    const passwordHash = await hashPassword(input.password);

    try {
      const user = await userService.createCustomerUser({
        name: input.name,
        email: input.email,
        ...(input.phone ? { phone: input.phone } : {}),
        passwordHash,
        authProviders: ["local"],
      });

      await auditLogService.create({
        action: AUTH_AUDIT_ACTIONS.register,
        actorUserId: user._id,
        actorRole: user.role,
        entityType: "user",
        entityId: user._id,
        summary: "Customer account registered",
        metadata: { authProvider: "local" },
        ...buildAuthContext(context),
      });
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;

      // Generic, non-enumerating response: controller returns the same body and
      // status as a successful registration. Audit the suppression internally.
      await auditLogService.create({
        action: AUTH_AUDIT_ACTIONS.registerDuplicate,
        actorRole: "customer",
        entityType: "auth",
        entityId: "unknown",
        summary: "Duplicate customer registration attempt suppressed",
        metadata: { reason: "duplicate_identifier" },
        ...buildAuthContext(context),
      });
    }
  }

  async login(input: LoginInput, context: AuthRequestContext): Promise<AuthTokensResult> {
    const user = await userService.findByEmailForAuth(input.email);
    const now = new Date();

    if (!user) {
      // Equalize timing with a real verification and keep the response generic.
      await verifyPassword(undefined, input.password);
      await this.auditLoginFailure(undefined, "unknown_account", context);
      throw invalidCredentials();
    }

    if (user.lockUntil && user.lockUntil.getTime() > now.getTime()) {
      // Still perform hash work so lock state is not trivially observable by timing.
      await verifyPassword(user.passwordHash, input.password);
      await this.auditLoginFailure(user._id, "account_locked", context);
      throw invalidCredentials();
    }

    const passwordValid = await verifyPassword(user.passwordHash, input.password);
    if (!passwordValid) {
      await userService.recordFailedLoginAttempt(user._id, now);
      await this.auditLoginFailure(user._id, "invalid_password", context);
      throw invalidCredentials();
    }

    if (user.role !== "customer") {
      // Customer login endpoint must never authenticate privileged accounts.
      await this.auditLoginFailure(user._id, "non_customer_account", context);
      throw invalidCredentials();
    }

    if (user.status !== "active") {
      await this.auditLoginFailure(user._id, `account_${user.status}`, context);
      throw accountNotActive();
    }

    const created = await sessionService.createSession({
      userId: user._id,
      ...buildAuthContext(context),
    });

    const authenticatedUser = await userService.recordSuccessfulLogin(user._id);
    const accessToken = signAccessToken({
      userId: String(authenticatedUser._id),
      role: authenticatedUser.role,
      tokenVersion: authenticatedUser.tokenVersion,
    });

    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.login,
      actorUserId: authenticatedUser._id,
      actorRole: authenticatedUser.role,
      entityType: "auth",
      entityId: authenticatedUser._id,
      summary: "Customer login succeeded",
      ...buildAuthContext(context),
    });

    return {
      accessToken,
      expiresInSeconds: getAccessTokenExpiresInSeconds(),
      user: toCustomerProfile(authenticatedUser),
      refreshToken: created.tokens.refreshToken,
      csrfToken: created.tokens.csrfToken,
    };
  }

  async refresh(
    refreshToken: string,
    csrfToken: string,
    context: AuthRequestContext,
  ): Promise<AuthTokensResult> {
    // Bind the double-submit CSRF token to the exact session being rotated.
    // Missing sessions are left to SessionService (which fails closed).
    const existing = await sessionService.getSessionByRefreshToken(refreshToken);
    if (existing) {
      const presentedHash = sha256(csrfToken);
      if (!existing.csrfTokenHash || !safeTokenEquals(presentedHash, existing.csrfTokenHash)) {
        throw new AppError("CSRF validation failed", HTTP_STATUS.FORBIDDEN, { code: "CSRF_INVALID" });
      }
    }

    let rotated;
    try {
      rotated = await sessionService.rotateSession({
        refreshToken,
        ...buildAuthContext(context),
      });
    } catch (error) {
      const code = error instanceof AppError ? error.code : "SESSION_ROTATION_FAILED";
      await auditLogService.create({
        action: AUTH_AUDIT_ACTIONS.refreshFailed,
        entityType: "auth",
        entityId: existing ? String(existing.userId) : "unknown",
        summary: "Session refresh rejected",
        metadata: { reason: code },
        ...buildAuthContext(context),
      });
      throw error;
    }

    const user = await userService.findById(rotated.session.userId);
    if (!user || user.role !== "customer" || user.status !== "active") {
      const reason =
        user?.status === "suspended" ? "suspended" : user?.status === "deactivated" ? "deactivated" : "admin_action";
      // Rotation already committed; revoke the whole family so the replacement
      // can never be used. Caller receives an error, never the new tokens.
      await sessionService.revokeFamily(rotated.tokens.tokenFamilyId, reason);

      await auditLogService.create({
        action: AUTH_AUDIT_ACTIONS.refreshFailed,
        ...(user ? { actorUserId: user._id, actorRole: user.role } : {}),
        entityType: "auth",
        entityId: user ? String(user._id) : String(rotated.session.userId),
        summary: "Session refresh rejected after rotation",
        metadata: { reason: user ? `account_${user.status}` : "account_missing" },
        ...buildAuthContext(context),
      });

      throw user ? accountNotActive() : invalidCredentials();
    }

    const accessToken = signAccessToken({
      userId: String(user._id),
      role: user.role,
      tokenVersion: user.tokenVersion,
    });

    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.refresh,
      actorUserId: user._id,
      actorRole: user.role,
      entityType: "auth",
      entityId: user._id,
      summary: "Session rotated",
      ...buildAuthContext(context),
    });

    return {
      accessToken,
      expiresInSeconds: getAccessTokenExpiresInSeconds(),
      user: toCustomerProfile(user),
      refreshToken: rotated.tokens.refreshToken,
      csrfToken: rotated.tokens.csrfToken,
    };
  }

  async logout(
    refreshToken: string | undefined,
    csrfToken: string | undefined,
    context: AuthRequestContext,
  ): Promise<void> {
    // Logout is idempotent: no cookie means there is nothing to revoke.
    if (!refreshToken) return;

    const existing = await sessionService.getSessionByRefreshToken(refreshToken);
    if (!existing) return;

    const presentedHash = sha256(csrfToken ?? "");
    if (!existing.csrfTokenHash || !safeTokenEquals(presentedHash, existing.csrfTokenHash)) {
      throw new AppError("CSRF validation failed", HTTP_STATUS.FORBIDDEN, { code: "CSRF_INVALID" });
    }

    await sessionService.revokeSession({
      sessionId: existing._id,
      reason: "logout",
    });

    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.logout,
      actorUserId: existing.userId,
      entityType: "auth",
      entityId: existing.userId,
      summary: "Customer logged out",
      ...buildAuthContext(context),
    });
  }

  async logoutAll(userId: string, context: AuthRequestContext): Promise<void> {
    // Revocation and tokenVersion bump must commit atomically so both refresh
    // sessions and already-issued access tokens are invalidated together.
    await runInTransaction(async (tx: ClientSession) => {
      await sessionService.revokeAllActiveSessionsForUser(userId, "logout_all", new Date(), tx);
      await userService.incrementTokenVersion(userId, { session: tx });
    });

    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.logoutAll,
      actorUserId: userId,
      entityType: "auth",
      entityId: userId,
      summary: "Customer logged out of all sessions",
      ...buildAuthContext(context),
    });
  }

  async me(user: SafeUserRecord): Promise<CustomerProfile> {
    return toCustomerProfile(user);
  }

  private async auditLoginFailure(
    userId: { toString(): string } | undefined,
    reason: string,
    context: AuthRequestContext,
  ): Promise<void> {
    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.loginFailed,
      ...(userId ? { actorUserId: userId.toString() } : {}),
      entityType: "auth",
      entityId: userId ? userId.toString() : "unknown",
      summary: "Customer login failed",
      metadata: { reason },
      ...buildAuthContext(context),
    });
  }
}

export const authService = new AuthService();
