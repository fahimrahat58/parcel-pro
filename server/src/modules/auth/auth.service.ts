import { Types, type ClientSession } from "mongoose";
import { HTTP_STATUS } from "../../constants/http-status";
import { AppError } from "../../errors/AppError";
import { safeTokenEquals } from "../../utils/crypto";
import { signAccessToken, getAccessTokenExpiresInSeconds } from "../../utils/jwt";
import { hashPassword, verifyPassword } from "../../utils/password";
import { sha256 } from "../../utils/security";
import { normalizeEmail } from "../../utils/security";
import { runInTransaction } from "../../utils/mongo-transaction";
import { env } from "../../config";
import { auditLogService } from "../audit/audit-log.service";
import { branchService } from "../branches/branch.service";
import { sessionService } from "../sessions/session.service";
import { userService, type SafeUserRecord } from "../users/user.service";
import { passwordResetTokenService } from "../password-reset/password-reset.service";
import { buildPasswordResetUrl, passwordResetMailer } from "../mailer/mailer.service";
import {
  ACCOUNT_NOT_ACTIVE_MESSAGE,
  AUTH_AUDIT_ACTIONS,
  GOOGLE_AUTH_INVALID_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  PASSWORD_RESET_INVALID_TOKEN_MESSAGE,
} from "./auth.constant";
import { toAuthUserProfile, toCustomerProfile, type AuthUserProfile } from "./auth.serializer";
import { verifyGoogleIdToken } from "./google-id-token";
import type {
  ForgotPasswordInput,
  GoogleLoginInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  StaffLoginInput,
} from "./auth.validation";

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

const googleAuthInvalid = (): AppError =>
  new AppError(GOOGLE_AUTH_INVALID_MESSAGE, HTTP_STATUS.UNAUTHORIZED, {
    code: "GOOGLE_AUTH_INVALID",
  });

const isInvalidResetTokenError = (): AppError =>
  new AppError(PASSWORD_RESET_INVALID_TOKEN_MESSAGE, HTTP_STATUS.BAD_REQUEST, {
    code: "INVALID_RESET_TOKEN",
  });

export class AuthService {
  async forgotPassword(
    input: ForgotPasswordInput,
    context: AuthRequestContext,
    options?: {
      beforeTokenCreate?: (input: { userId: Types.ObjectId; session: ClientSession }) => Promise<void>;
    },
  ): Promise<void> {
    // 1) Preflight mailer config before any account lookup (uniform 503, no enumeration).
    passwordResetMailer.assertConfigured();

    // 2) Normalize email and initial lookup only to obtain candidate userId.
    const normalizedEmail = normalizeEmail(input.email);
    const candidate = await userService.findByNormalizedEmail(normalizedEmail);
    const candidateUserId = candidate?._id;

    // 3) If no user exists, return generic response (no tx/token/email).
    if (!candidateUserId) {
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + env.PASSWORD_RESET_TOKEN_EXPIRES_MINUTES * 60 * 1000);

    let createdToken:
      | { token: string; recordId: Types.ObjectId; userId: Types.ObjectId }
      | undefined;

    // 5-8) Transaction: lock, re-read/re-check eligibility, invalidate+create token only if eligible.
    await runInTransaction(async (tx) => {
      // 4/6) Acquire existing per-user auth-state lock.
      await sessionService.acquireUserAuthStateLock(candidateUserId, tx);

      // Test seam for deterministic race coverage (no behavior change in production).
      // Runs after lock acquisition and before authoritative eligibility re-read.
      if (options?.beforeTokenCreate) {
        await options.beforeTokenCreate({ userId: candidateUserId, session: tx });
      }

      // 7) Re-read user inside transaction (eligibility fields only).
      const lockedUser = await userService.findById(candidateUserId, { session: tx });

      // 8/9) Authoritative eligibility check.
      if (!lockedUser || lockedUser.role !== "customer" || lockedUser.status !== "active") {
        // No token, no invalidation, no email. Clean tx exit.
        return;
      }

      // 10) Eligible: invalidate outstanding active reset tokens, then create new token.
      await passwordResetTokenService.invalidateOutstandingTokensForUserInTransaction({
        userId: lockedUser._id,
        purpose: "password_reset",
        now,
        session: tx,
      });

      const created = await passwordResetTokenService.createTokenInTransaction(
        {
          userId: lockedUser._id,
          purpose: "password_reset",
          expiresAt,
          now,
          ...(context.ip ? { requestedIp: context.ip } : {}),
          ...(context.userAgent ? { userAgent: context.userAgent } : {}),
        },
        { session: tx },
      );

      createdToken = {
        token: created.token,
        recordId: created.record._id,
        userId: lockedUser._id,
      };
    });

    // Ineligible/missing on re-read: generic 200, no email.
    if (!createdToken) {
      return;
    }

    // 11-14) Send email only after successful commit.
    const tokenForDelivery = createdToken;
    try {
      const resetUrl = buildPasswordResetUrl(env.PASSWORD_RESET_URL_BASE, tokenForDelivery.token);
      await passwordResetMailer.sendPasswordResetEmail({
        to: normalizedEmail,
        resetUrl,
        expiresInMinutes: env.PASSWORD_RESET_TOKEN_EXPIRES_MINUTES,
      });
    } catch {
      // Delivery failure after token creation: best-effort invalidate by record ID, safe internal audit, generic 200.
      try {
        await passwordResetTokenService.invalidateTokenById({ tokenId: tokenForDelivery.recordId, now: new Date() });
      } catch {
        // Best-effort only; never leak details.
      }

      try {
        await auditLogService.create({
          action: AUTH_AUDIT_ACTIONS.passwordResetDeliveryFailed,
          actorUserId: tokenForDelivery.userId,
          actorRole: "customer",
          entityType: "password_reset",
          entityId: String(tokenForDelivery.recordId),
          summary: "Password reset email delivery failed",
          metadata: { reason: "delivery_failed", provider: "smtp" },
          ...buildAuthContext(context),
        });
      } catch {
        // Never fail the generic response because of audit/logging issues.
      }

      return;
    }

    // 15) Successful delivery: safe audit after commit.
    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.passwordResetRequested,
      actorUserId: tokenForDelivery.userId,
      actorRole: "customer",
      entityType: "password_reset",
      entityId: String(tokenForDelivery.recordId),
      summary: "Password reset requested",
      metadata: { provider: "smtp", delivery: "sent" },
      ...buildAuthContext(context),
    });
  }

  async resetPassword(input: ResetPasswordInput, context: AuthRequestContext): Promise<void> {
    // 1) Hash submitted token.
    const tokenHash = sha256(input.token);
    const now = new Date();

    const result = await runInTransaction(async (tx) => {
      // 3) Find candidate reset-token record inside tx (not authoritative).
      const candidate = await passwordResetTokenService.findCandidateByTokenHash(tokenHash, "password_reset", {
        session: tx,
      });
      // 4) No candidate => generic invalid token.
      if (!candidate) {
        throw isInvalidResetTokenError();
      }

      // 5) Acquire existing per-user auth-state lock before consuming token.
      await sessionService.acquireUserAuthStateLock(candidate.userId, tx);

      // 6) Atomically consume token with conditional update.
      const consumed = await passwordResetTokenService.consumeTokenForUserInTransaction({
        tokenHash,
        userId: candidate.userId,
        purpose: "password_reset",
        now,
        session: tx,
      });
      // 7) Consumption failure => same generic invalid token.
      if (!consumed) {
        throw isInvalidResetTokenError();
      }

      // 8) Re-read target user in tx with +passwordHash +google.
      const user = await userService.findByIdForAuthInTx(candidate.userId, tx);
      // 9) Missing or ineligible => generic invalid token (fail closed, no disclosure).
      if (!user || user.role !== "customer" || user.status !== "active") {
        throw isInvalidResetTokenError();
      }

      // 10-11) Hash password and apply credential mutation in same tx.
      const passwordHash = await hashPassword(input.newPassword);
      const updated = await userService.applyPasswordResetInTransaction({
        userId: user._id,
        passwordHash,
        now,
        session: tx,
      });
      if (!updated) {
        throw isInvalidResetTokenError();
      }

      // 12) Revoke all active sessions/families in same tx.
      await sessionService.revokeAllActiveSessionsForUser(user._id, "password_reset", now, tx);

      // 13) Invalidate other outstanding password-reset tokens in same tx.
      await passwordResetTokenService.invalidateOutstandingTokensForUserInTransaction({
        userId: user._id,
        purpose: "password_reset",
        now,
        session: tx,
        excludeTokenId: consumed._id,
      });

      return { userId: updated._id, role: updated.role };
    });

    // 15) Safe audit after commit.
    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.passwordResetCompleted,
      actorUserId: result.userId,
      actorRole: result.role,
      entityType: "auth",
      entityId: result.userId,
      summary: "Password reset completed",
      metadata: { provider: "local", sessionsRevoked: true },
      ...buildAuthContext(context),
    });
  }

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
      role: user.role,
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

  async googleLogin(input: GoogleLoginInput, context: AuthRequestContext): Promise<AuthTokensResult> {
    const verified = await verifyGoogleIdToken(input.idToken);

    type TxOutcome =
      | {
          ok: true;
          user: SafeUserRecord;
          sessionId: Types.ObjectId;
          refreshToken: string;
          csrfToken: string;
          auditAction:
            | typeof AUTH_AUDIT_ACTIONS.googleLogin
            | typeof AUTH_AUDIT_ACTIONS.googleRegister
            | typeof AUTH_AUDIT_ACTIONS.googleLink;
          summary: string;
        }
      | { ok: false; reason: string; actorUserId?: Types.ObjectId };

    const issueInTx = async (
      user: SafeUserRecord,
      tx: ClientSession,
      auditAction:
        | typeof AUTH_AUDIT_ACTIONS.googleLogin
        | typeof AUTH_AUDIT_ACTIONS.googleRegister
        | typeof AUTH_AUDIT_ACTIONS.googleLink,
      summary: string,
    ): Promise<TxOutcome> => {
      if (user.role !== "customer" || user.status !== "active") {
        return { ok: false, reason: "account_not_eligible", actorUserId: user._id };
      }

      const created = await sessionService.createSession({
        userId: user._id,
        role: "customer",
        session: tx,
        ...buildAuthContext(context),
      });

      return {
        ok: true,
        user: { ...user, role: "customer" },
        sessionId: created.session._id,
        refreshToken: created.tokens.refreshToken,
        csrfToken: created.tokens.csrfToken,
        auditAction,
        summary,
      };
    };

    const rejectInTx = (reason: string, actorUserId?: Types.ObjectId): TxOutcome => ({
      ok: false,
      reason,
      ...(actorUserId ? { actorUserId } : {}),
    });

    const runOnce = async (): Promise<TxOutcome> =>
      runInTransaction(async (tx) => {
        const bySubject = await userService.findByGoogleIdForAuth(verified.subject, tx);

        if (bySubject) {
          await sessionService.acquireUserAuthStateLock(bySubject._id, tx);
          const locked = await userService.findByIdForAuthInTx(bySubject._id, tx);
          if (!locked || locked.role !== "customer" || locked.status !== "active") {
            return rejectInTx("account_not_eligible", bySubject._id);
          }
          if (locked.google?.googleId !== verified.subject) {
            return rejectInTx("identity_conflict", locked._id);
          }
          if (locked.google?.email && locked.google.email !== verified.email) {
            return rejectInTx("identity_conflict", locked._id);
          }
          const emailOwner = await userService.findByEmailForAuthInTx(verified.email, tx);
          if (emailOwner && String(emailOwner._id) !== String(locked._id)) {
            return rejectInTx("identity_conflict", locked._id);
          }

          const linked = await userService.ensureGoogleLinkOnUser(locked._id, verified, tx);
          if (!linked) return rejectInTx("account_not_eligible", locked._id);
          return issueInTx(linked, tx, AUTH_AUDIT_ACTIONS.googleLogin, "Customer signed in with Google");
        }

        const byEmail = await userService.findByEmailForAuthInTx(verified.email, tx);
        if (byEmail) {
          await sessionService.acquireUserAuthStateLock(byEmail._id, tx);
          const locked = await userService.findByIdForAuthInTx(byEmail._id, tx);
          if (!locked) return rejectInTx("account_not_eligible");
          if (locked.role !== "customer") {
            return rejectInTx("account_not_eligible");
          }
          if (locked.status !== "active") {
            return rejectInTx("account_not_eligible", locked._id);
          }
          if (locked.google?.googleId && locked.google.googleId !== verified.subject) {
            return rejectInTx("identity_conflict", locked._id);
          }
          if (locked.google?.googleId === verified.subject) {
            const ensured = await userService.ensureGoogleLinkOnUser(locked._id, verified, tx);
            if (!ensured) return rejectInTx("account_not_eligible", locked._id);
            return issueInTx(ensured, tx, AUTH_AUDIT_ACTIONS.googleLogin, "Customer signed in with Google");
          }

          const linked = await userService.linkGoogleToExistingCustomer(locked._id, verified, tx);
          if (!linked) return rejectInTx("identity_conflict", locked._id);
          return issueInTx(linked, tx, AUTH_AUDIT_ACTIONS.googleLink, "Google identity linked to customer account");
        }

        const createdUser = await userService.createGoogleCustomerUser(
          {
            name: verified.email.split("@")[0] || "Customer",
            email: verified.email,
            google: {
              googleId: verified.subject,
              email: verified.email,
              emailVerified: true,
              linkedAt: new Date(),
            },
          },
          tx,
        );

        return issueInTx(createdUser, tx, AUTH_AUDIT_ACTIONS.googleRegister, "Customer account created via Google");
      });

    let outcome: TxOutcome;
    try {
      outcome = await runOnce();
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        // Transaction aborted; re-read to distinguish safe concurrent outcomes from conflicts.
        const existingBySubject = await userService.findByGoogleId(verified.subject);
        const existingByEmail = await userService.findByNormalizedEmail(verified.email);
        const sameSubjectOwner =
          existingBySubject && existingBySubject.role === "customer" && existingBySubject.status === "active";
        const sameEmailLinkedOwner =
          existingByEmail &&
          existingByEmail.role === "customer" &&
          existingByEmail.status === "active" &&
          (await userService.findByIdForAuth(existingByEmail._id))?.google?.googleId === verified.subject;

        if (sameSubjectOwner || sameEmailLinkedOwner) {
          return this.googleLoginAfterVerified(verified, context);
        }

        // Recoverable race: email owner exists as active customer with no google link and subject is unowned.
        // Retry once through the same locked transactional path; it will link-or-reject safely.
        const emailOwnerAuth = existingByEmail ? await userService.findByIdForAuth(existingByEmail._id) : null;
        const recoverableEmailLinkRace =
          !existingBySubject &&
          !!emailOwnerAuth &&
          emailOwnerAuth.role === "customer" &&
          emailOwnerAuth.status === "active" &&
          !emailOwnerAuth.google?.googleId;

        if (recoverableEmailLinkRace) {
          try {
            outcome = await runOnce();
          } catch (retryError) {
            if (isDuplicateKeyError(retryError)) {
              const subjectAfterRetry = await userService.findByGoogleId(verified.subject);
              if (subjectAfterRetry && subjectAfterRetry.role === "customer" && subjectAfterRetry.status === "active") {
                return this.googleLoginAfterVerified(verified, context);
              }
            }
            await auditLogService.create({
              action: AUTH_AUDIT_ACTIONS.googleLoginFailed,
              entityType: "auth",
              entityId: "unknown",
              summary: "Google authentication rejected",
              metadata: { reason: "identity_conflict", provider: "google" },
              ...buildAuthContext(context),
            });
            throw googleAuthInvalid();
          }
        } else {
          await auditLogService.create({
            action: AUTH_AUDIT_ACTIONS.googleLoginFailed,
            entityType: "auth",
            entityId: "unknown",
            summary: "Google authentication rejected",
            metadata: { reason: "identity_conflict", provider: "google" },
            ...buildAuthContext(context),
          });
          throw googleAuthInvalid();
        }
      } else if (error instanceof AppError) {
        if (error.code === "GOOGLE_AUTH_NOT_CONFIGURED") throw error;
        if (error.code === "GOOGLE_AUTH_INVALID") throw error;
        throw error;
      } else {
        throw error;
      }
    }

    const txOutcome = outcome;
    if (!txOutcome.ok) {
      await auditLogService.create({
        action: AUTH_AUDIT_ACTIONS.googleLoginFailed,
        ...(txOutcome.actorUserId ? { actorUserId: txOutcome.actorUserId, actorRole: "customer" } : {}),
        entityType: "auth",
        entityId: txOutcome.actorUserId ? txOutcome.actorUserId : "unknown",
        summary: "Google authentication rejected",
        metadata: { reason: txOutcome.reason, provider: "google" },
        ...buildAuthContext(context),
      });
      throw googleAuthInvalid();
    }

    // Commit has succeeded; issue credentials and record audit.
    const accessToken = signAccessToken({
      userId: String(txOutcome.user._id),
      role: "customer",
      tokenVersion: txOutcome.user.tokenVersion,
      sessionId: String(txOutcome.sessionId),
    });

    await auditLogService.create({
      action: txOutcome.auditAction,
      actorUserId: txOutcome.user._id,
      actorRole: "customer",
      entityType: "auth",
      entityId: txOutcome.user._id,
      summary: txOutcome.summary,
      metadata: { provider: "google" },
      ...buildAuthContext(context),
    });

    return {
      accessToken,
      expiresInSeconds: getAccessTokenExpiresInSeconds(),
      user: toCustomerProfile(txOutcome.user),
      refreshToken: txOutcome.refreshToken,
      csrfToken: txOutcome.csrfToken,
    };
  }

  // Used only for safe duplicate-key reconciliation after an aborted tx.
  private async googleLoginAfterVerified(
    verified: { subject: string; email: string; emailVerified: true },
    context: AuthRequestContext,
  ): Promise<AuthTokensResult> {
    const result = await runInTransaction(async (tx) => {
      const bySubject = await userService.findByGoogleIdForAuth(verified.subject, tx);
      if (!bySubject) return null;
      await sessionService.acquireUserAuthStateLock(bySubject._id, tx);
      const locked = await userService.findByIdForAuthInTx(bySubject._id, tx);
      if (!locked || locked.role !== "customer" || locked.status !== "active" || locked.google?.googleId !== verified.subject) {
        return null;
      }
      if (locked.google?.email && locked.google.email !== verified.email) return null;
      const emailOwner = await userService.findByEmailForAuthInTx(verified.email, tx);
      if (emailOwner && String(emailOwner._id) !== String(locked._id)) return null;
      const linked = await userService.ensureGoogleLinkOnUser(locked._id, verified, tx);
      if (!linked) return null;

      const created = await sessionService.createSession({
        userId: linked._id,
        role: "customer",
        session: tx,
        ...buildAuthContext(context),
      });
      return { linked, sessionId: created.session._id, refreshToken: created.tokens.refreshToken, csrfToken: created.tokens.csrfToken };
    });

    if (!result) throw googleAuthInvalid();

    const accessToken = signAccessToken({
      userId: String(result.linked._id),
      role: "customer",
      tokenVersion: result.linked.tokenVersion,
      sessionId: String(result.sessionId),
    });
    await auditLogService.create({
      action: AUTH_AUDIT_ACTIONS.googleLogin,
      actorUserId: result.linked._id,
      actorRole: "customer",
      entityType: "auth",
      entityId: result.linked._id,
      summary: "Customer signed in with Google",
      metadata: { provider: "google" },
      ...buildAuthContext(context),
    });
    return {
      accessToken,
      expiresInSeconds: getAccessTokenExpiresInSeconds(),
      user: toCustomerProfile({ ...result.linked, role: "customer" }),
      refreshToken: result.refreshToken,
      csrfToken: result.csrfToken,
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

    // Operator login is fail-closed: require assigned branch and real active-branch validation.
    // Credentials and account eligibility are verified first; no session/tokens are created before this passes.
    if (user.role === "operator") {
      if (!user.branchId) {
        await this.auditStaffLoginFailure(user._id, "operator_branch_missing", context);
        throw new AppError("Operator branch assignment is required", HTTP_STATUS.FORBIDDEN, {
          code: "OPERATOR_BRANCH_REQUIRED",
        });
      }
      try {
        await branchService.assertActiveBranchForOperatorAuth(user.branchId);
      } catch (error) {
        const code =
          error instanceof AppError ? (error.code ?? "operator_branch_invalid") : "operator_branch_validation_unavailable";
        await this.auditStaffLoginFailure(user._id, `operator_branch_${String(code).toLowerCase()}`, context);
        throw error;
      }
    }

    const authenticatedUser = await userService.recordSuccessfulLogin(user._id);

    const created = await sessionService.createSession({
      userId: authenticatedUser._id,
      role: authenticatedUser.role,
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
        validateUser: async ({ userId, session, sessionRole }) => {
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

          // Role change invalidates refresh (fail closed). Compare against the session's bound role.
          if (user.role !== sessionRole) {
            return { ok: false as const, reason: "account_missing" };
          }

          // Operator refresh remains fail-closed: require assigned active branch.
          // Validation runs inside the rotation transaction (session provided) and before
          // replacement issuance. On failure the session service revokes the family and
          // returns no replacement tokens.
          if (user.role === "operator") {
            if (!user.branchId) {
              return {
                ok: false as const,
                reason: "app_error" as const,
                error: new AppError("Operator branch assignment is required", HTTP_STATUS.FORBIDDEN, {
                  code: "OPERATOR_BRANCH_REQUIRED",
                }),
              };
            }
            try {
              await branchService.assertActiveBranchForOperatorAuth(user.branchId, { session });
            } catch (error) {
              if (error instanceof AppError) {
                return { ok: false as const, reason: "app_error" as const, error };
              }
              return {
                ok: false as const,
                reason: "app_error" as const,
                error: new AppError("Operator branch validation is unavailable", HTTP_STATUS.FORBIDDEN, {
                  code: "OPERATOR_BRANCH_VALIDATION_UNAVAILABLE",
                }),
              };
            }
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
