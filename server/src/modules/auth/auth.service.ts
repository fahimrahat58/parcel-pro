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
import { toAuthUserProfile, toCustomerProfile, type AuthUserProfile, type CustomerProfile } from "./auth.serializer";
import type { LoginInput, RegisterInput, StaffLoginInput } from "./auth.validation";

export interface AuthRequestContext {
  ip?: string;
  userAgent?: string;
}

export interface AuthTokensResult {
  accessToken: string;
  expiresInSeconds: number;
  user: AuthUserProfile;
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
      sessionId: String(created.session._id),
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

  async staffLogin(input: StaffLoginInput, context: AuthRequestContext): Promise<AuthTokensResult> {
    const email = input.email;
    const user = await userService.findByEmailForAuth(email);

    // Generic invalid-credential response to avoid account enumeration.
    if (!user) {
      await this.auditStaffLoginFailure(undefined, "user_not_found", context);
      throw invalidCredentials();
    }

    // Only admin/operator may use staff authentication.
    if (user.role !== "admin" && user.role !== "operator") {
      await this.auditStaffLoginFailure(user._id, "disallowed_role", context);
      throw invalidCredentials();
    }

    // Operator login is fail-closed until the real Branch module exists and can
    // validate that the assigned branch exists and is active. A non-empty branchId
    // is NOT sufficient. No fake Branch model/service/allow-list is created.
    if (user.role === "operator") {
      if (!user.branchId) {
        await this.auditStaffLoginFailure(user._id, "operator_branch_missing", context);
      } else {
        await this.auditStaffLoginFailure(user._id, "operator_branch_validation_unavailable", context);
      }
      throw new AppError(
        "Operator authentication is unavailable until branch assignment is validated",
        HTTP_STATUS.FORBIDDEN,
        { code: "OPERATOR_BRANCH_VALIDATION_UNAVAILABLE" },
      );
    }

    if (user.status !== "active") {
      // Do not create a session for suspended/deactivated accounts.
      await this.auditStaffLoginFailure(user._id, `status_${user.status}`, context);
      throw accountNotActive();
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      await this.auditStaffLoginFailure(user._id, "account_locked", context);
      throw invalidCredentials();
    }

    if (!user.passwordHash) {
      await this.auditStaffLoginFailure(user._id, "missing_password_hash", context);
      throw invalidCredentials();
    }

    const passwordOk = await verifyPassword(user.passwordHash, input.password);
    if (!passwordOk) {
      await userService.recordFailedLoginAttempt(user._id);
      await this.auditStaffLoginFailure(user._id, "bad_password", context);
      throw invalidCredentials();
    }

    const authenticatedUser = await userService.recordSuccessfulLogin(user._id);

    const created = await sessionService.createSession({
      userId: authenticatedUser._id,
      ...buildAuthContext(context),
    });

    // Access token carries the real session id (sid) so protected requests can
    // be bound to a server-side session record (P3-D session binding).
    const accessToken = signAccessToken({
      userId: String(authenticatedUser._id),
      role: authenticatedUser.role,
      tokenVersion: authenticatedUser.tokenVersion,
      sessionId: String(created.session._id),
    });

    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.staffLogin,
      actorUserId: authenticatedUser._id,
      actorRole: authenticatedUser.role,
      entityType: "auth",
      entityId: authenticatedUser._id,
      summary: "Staff login succeeded",
      metadata: { role: authenticatedUser.role },
      ...buildAuthContext(context),
    });

    return {
      accessToken,
      expiresInSeconds: getAccessTokenExpiresInSeconds(),
      user: toAuthUserProfile(authenticatedUser),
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
        // Validate user INSIDE the rotation transaction (after claim + user lock).
        // Mandatory: rejects missing/suspended/deactivated/role-changed users so a
        // concurrent status/role change cannot produce a usable replacement.
        validateUser: async ({ userId, session }) => {
          const user = await userService.findById(userId, { session });
          if (!user) {
            return { ok: false as const, reason: "account_missing" };
          }
          if (user.status === "suspended") return { ok: false as const, reason: "suspended" };
          if (user.status === "deactivated") return { ok: false as const, reason: "deactivated" };
          if (user.status !== "active") return { ok: false as const, reason: "account_missing" };

          // Role must be a currently supported, active canonical role.
          if (user.role !== "customer" && user.role !== "admin" && user.role !== "operator") {
            return { ok: false as const, reason: "account_missing" };
          }

          // Operator refresh remains fail-closed until the real Branch module exists
          // and can validate that the assigned branch exists and is active.
          // A non-empty branchId alone is NOT sufficient.
          if (user.role === "operator") {
            return { ok: false as const, reason: "account_missing" };
          }

          return { ok: true as const, user };
        },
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

    // rotated.user was validated inside the transaction as an active allowed role.
    const accessToken = signAccessToken({
      userId: String(rotated.user._id),
      role: rotated.user.role,
      tokenVersion: rotated.user.tokenVersion,
      sessionId: String(rotated.session._id),
    });

    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.refresh,
      actorUserId: rotated.user._id,
      actorRole: rotated.user.role,
      entityType: "auth",
      entityId: rotated.user._id,
      summary: "Session rotated",
      ...buildAuthContext(context),
    });

    return {
      accessToken,
      expiresInSeconds: getAccessTokenExpiresInSeconds(),
      user: toAuthUserProfile(rotated.user),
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
      summary: "User logged out of all sessions",
      ...buildAuthContext(context),
    });
  }

  async me(user: SafeUserRecord): Promise<AuthUserProfile> {
    return toAuthUserProfile(user);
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

  private async auditStaffLoginFailure(
    userId: { toString(): string } | undefined,
    reason: string,
    context: AuthRequestContext,
  ): Promise<void> {
    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.staffLoginFailed,
      ...(userId ? { actorUserId: userId.toString() } : {}),
      entityType: "auth",
      entityId: userId ? userId.toString() : "unknown",
      summary: "Staff login failed",
      metadata: { reason },
      ...buildAuthContext(context),
    });
  }
}

export const authService = new AuthService();
