import mongoose, { type ClientSession, type FilterQuery, type QueryOptions, Types } from "mongoose";
import { AUTH_LOCKOUT } from "../../constants/auth";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { assertValidObjectId } from "../../utils/object-id";
import { normalizeEmail } from "../../utils/security";
import { runInTransaction } from "../../utils/mongo-transaction";
import { SystemLock } from "../system/system-lock.model";
import { SessionFamily } from "../sessions/session-family.model";
import { AuthSession } from "../sessions/session.model";
import { User } from "./user.model";
import type { IUser, UserDocument } from "./user.interface";
import type { UserStatus } from "./user.constant";

const SAFE_USER_PROJECTION =
  "_id name email phone role status branchId authProviders isEmailVerified mustChangePassword lastLoginAt createdAt updatedAt tokenVersion";

export type SafeAuthUserRecord = SafeUserRecord & {
  passwordHash?: string;
  failedLoginCount?: number;
  lockUntil?: Date;
  google?: IUser["google"];
};

export type SafeUserRecord = Pick<
  IUser,
  | "name"
  | "email"
  | "phone"
  | "role"
  | "status"
  | "branchId"
  | "authProviders"
  | "isEmailVerified"
  | "mustChangePassword"
  | "lastLoginAt"
  | "createdAt"
  | "updatedAt"
  | "tokenVersion"
> & { _id: Types.ObjectId };

export interface CreateCustomerUserInput {
  name: string;
  email: string;
  phone?: string;
  passwordHash?: string;
  authProviders: IUser["authProviders"];
  isEmailVerified?: boolean;
  google?: IUser["google"];
  mustChangePassword?: boolean;
}

export interface UpdateAllowedProfileFieldsInput {
  name?: string;
  phone?: string;
}

export interface UserServiceOptions {
  session?: QueryOptions["session"];
}

const toObjectId = (id: string | Types.ObjectId): Types.ObjectId =>
  typeof id === "string" ? assertValidObjectId(id, "userId") : id;

// Serializes admin status transitions so two concurrent demotions cannot each
// observe the other admin as active and both commit, leaving zero active admins.
const ADMIN_STATUS_LOCK_KEY = "admin-status-change";

const ensureAdminStatusLock = async (): Promise<void> => {
  // If the DB is not connected the surrounding transaction will fail safely.
  if (mongoose.connection.readyState !== 1) return;
  const existing = await SystemLock.findOne({ key: ADMIN_STATUS_LOCK_KEY }).select("_id").lean().exec();
  if (existing) return;
  try {
    await SystemLock.updateOne(
      { key: ADMIN_STATUS_LOCK_KEY },
      { $setOnInsert: { key: ADMIN_STATUS_LOCK_KEY, version: 0 } },
      { upsert: true },
    ).exec();
  } catch (error) {
    // Concurrent initializer won the upsert; the lock document now exists.
    if ((error as { code?: number }).code !== 11000) throw error;
  }
};

export class UserService {
  async findById(
    id: string | Types.ObjectId,
    options: UserServiceOptions = {},
  ): Promise<SafeUserRecord | null> {
    return User.findById(toObjectId(id))
      .select(SAFE_USER_PROJECTION)
      .session(options.session ?? null)
      .lean<SafeUserRecord>()
      .exec();
  }

  async findByNormalizedEmail(
    email: string,
    options: UserServiceOptions = {},
  ): Promise<SafeUserRecord | null> {
    const normalized = normalizeEmail(email);
    return User.findOne({ email: normalized } as FilterQuery<IUser>)
      .select(SAFE_USER_PROJECTION)
      .session(options.session ?? null)
      .lean<SafeUserRecord>()
      .exec();
  }

  async findByGoogleId(
    googleId: string,
    options: UserServiceOptions = {},
  ): Promise<SafeUserRecord | null> {
    const id = googleId.trim();
    if (!id) return null;
    return User.findOne({ "google.googleId": id } as FilterQuery<IUser>)
      .select(SAFE_USER_PROJECTION)
      .session(options.session ?? null)
      .lean<SafeUserRecord>()
      .exec();
  }

  async findByGoogleIdForAuth(
    googleId: string,
    session: ClientSession,
  ): Promise<SafeAuthUserRecord | null> {
    const id = googleId.trim();
    if (!id) return null;
    return User.findOne({ "google.googleId": id } as FilterQuery<IUser>)
      .select(
        `${SAFE_USER_PROJECTION} passwordHash failedLoginCount lockUntil google.googleId google.email google.emailVerified google.linkedAt`,
      )
      .session(session)
      .lean<SafeAuthUserRecord>()
      .exec();
  }

  async findByEmailForAuth(email: string): Promise<SafeAuthUserRecord | null> {
    const normalized = normalizeEmail(email);
    return User.findOne({ email: normalized } as FilterQuery<IUser>)
      .select(
        `${SAFE_USER_PROJECTION} passwordHash failedLoginCount lockUntil google.googleId google.email google.emailVerified google.linkedAt`,
      )
      .lean<SafeAuthUserRecord>()
      .exec();
  }

  async findByEmailForAuthInTx(email: string, session: ClientSession): Promise<SafeAuthUserRecord | null> {
    const normalized = normalizeEmail(email);
    return User.findOne({ email: normalized } as FilterQuery<IUser>)
      .select(
        `${SAFE_USER_PROJECTION} passwordHash failedLoginCount lockUntil google.googleId google.email google.emailVerified google.linkedAt`,
      )
      .session(session)
      .lean<SafeAuthUserRecord>()
      .exec();
  }

  async findByIdForAuth(id: string | Types.ObjectId): Promise<SafeAuthUserRecord | null> {
    return User.findById(toObjectId(id))
      .select(
        `${SAFE_USER_PROJECTION} passwordHash failedLoginCount lockUntil google.googleId google.email google.emailVerified google.linkedAt`,
      )
      .lean<SafeAuthUserRecord>()
      .exec();
  }

  async findByIdForAuthInTx(id: string | Types.ObjectId, session: ClientSession): Promise<SafeAuthUserRecord | null> {
    return User.findById(toObjectId(id))
      .select(
        `${SAFE_USER_PROJECTION} passwordHash failedLoginCount lockUntil google.googleId google.email google.emailVerified google.linkedAt`,
      )
      .session(session)
      .lean<SafeAuthUserRecord>()
      .exec();
  }

  async createCustomerUser(input: CreateCustomerUserInput): Promise<SafeUserRecord> {
    // Security: public/customer creation path must never assign operator/admin roles.
    const doc = await User.create({
      name: input.name,
      email: normalizeEmail(input.email),
      ...(input.phone ? { phone: input.phone } : {}),
      ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
      ...(input.google ? { google: input.google } : {}),
      role: "customer",
      status: "active",
      authProviders: input.authProviders,
      isEmailVerified: input.isEmailVerified ?? false,
      mustChangePassword: input.mustChangePassword ?? false,
      failedLoginCount: 0,
      tokenVersion: 0,
    });

    const safe = await this.findById(doc._id);
    if (!safe) {
      throw new AppError("Failed to load created user", HTTP_STATUS.INTERNAL_SERVER_ERROR, {
        code: "USER_CREATE_READBACK_FAILED",
      });
    }
    return safe;
  }

  async createGoogleCustomerUser(
    input: { name: string; email: string; google: NonNullable<IUser["google"]> },
    session: ClientSession,
  ): Promise<SafeUserRecord> {
    const [doc] = await User.create(
      [
        {
          name: input.name,
          email: normalizeEmail(input.email),
          role: "customer",
          status: "active",
          authProviders: ["google"],
          isEmailVerified: true,
          google: input.google,
          mustChangePassword: false,
          failedLoginCount: 0,
          tokenVersion: 0,
        },
      ],
      { session },
    );
    if (!doc) {
      throw new AppError("Failed to create user", HTTP_STATUS.INTERNAL_SERVER_ERROR, { code: "USER_CREATE_FAILED" });
    }
    const safe = await User.findById(doc._id).select(SAFE_USER_PROJECTION).session(session).lean<SafeUserRecord>().exec();
    if (!safe) {
      throw new AppError("Failed to load created user", HTTP_STATUS.INTERNAL_SERVER_ERROR, { code: "USER_CREATE_READBACK_FAILED" });
    }
    return safe;
  }

  async linkGoogleToExistingCustomer(
    id: string | Types.ObjectId,
    verified: { subject: string; email: string; emailVerified: true },
    session: ClientSession,
  ): Promise<SafeUserRecord | null> {
    const userId = toObjectId(id);
    // Must include select:false credential fields so pre-validate/provider reconciliation
    // preserves existing local auth and we never overwrite/lose passwordHash.
    const existing = await User.findById(userId).select("+passwordHash +google").session(session).exec();
    if (!existing) return null;
    if (existing.role !== "customer" || existing.status !== "active") return null;
    if (existing.google?.googleId && existing.google.googleId !== verified.subject) return null;
    if (existing.email !== normalizeEmail(verified.email)) return null;

    const providers = new Set(existing.authProviders ?? []);
    providers.add("google");
    if (existing.passwordHash) providers.add("local");
    // preserve local if present; never remove.
    existing.google = {
      googleId: verified.subject,
      email: verified.email,
      emailVerified: true,
      linkedAt: existing.google?.linkedAt ?? new Date(),
    };
    existing.authProviders = Array.from(providers) as IUser["authProviders"];
    // Keep isEmailVerified true if already true; Google verification also confirms it.
    existing.isEmailVerified = true;
    // Never touch role/branchId/passwordHash/name/phone/status/tokenVersion.
    await existing.save({ session });

    return User.findById(userId).select(SAFE_USER_PROJECTION).session(session).lean<SafeUserRecord>().exec();
  }

  async ensureGoogleLinkOnUser(
    id: string | Types.ObjectId,
    verified: { subject: string; email: string; emailVerified: true },
    session: ClientSession,
  ): Promise<SafeUserRecord | null> {
    const userId = toObjectId(id);
    // Must include select:false credential fields so pre-validate/provider reconciliation
    // preserves existing local auth and we never overwrite/lose passwordHash.
    const existing = await User.findById(userId).select("+passwordHash +google").session(session).exec();
    if (!existing) return null;
    if (existing.role !== "customer" || existing.status !== "active") return null;
    if (existing.google?.googleId && existing.google.googleId !== verified.subject) return null;
    if (existing.google?.email && existing.google.email !== verified.email) return null;

    const providers = new Set(existing.authProviders ?? []);
    providers.add("google");
    if (existing.passwordHash) providers.add("local");
    existing.google = {
      googleId: verified.subject,
      email: verified.email,
      emailVerified: true,
      linkedAt: existing.google?.linkedAt ?? new Date(),
    };
    existing.authProviders = Array.from(providers) as IUser["authProviders"];
    existing.isEmailVerified = true;
    await existing.save({ session });

    return User.findById(userId).select(SAFE_USER_PROJECTION).session(session).lean<SafeUserRecord>().exec();
  }

  async updateAllowedProfileFields(
    id: string | Types.ObjectId,
    input: UpdateAllowedProfileFieldsInput,
  ): Promise<SafeUserRecord> {
    const update: Record<string, unknown> = {};
    if (input.name !== undefined) update.name = input.name;
    if (input.phone !== undefined) update.phone = input.phone; // schema setter normalizes ""/whitespace

    if (Object.keys(update).length === 0) {
      const existing = await this.findById(id);
      if (!existing) throw this.notFound();
      return existing;
    }

    const updated = await User.findByIdAndUpdate(toObjectId(id), { $set: update }, {
      new: true,
      runValidators: true,
      context: "query",
    })
      .select(SAFE_USER_PROJECTION)
      .lean<SafeUserRecord>()
      .exec();

    if (!updated) throw this.notFound();
    return updated;
  }

  async updateAccountStatus(
    id: string | Types.ObjectId,
    status: UserStatus,
    options: { actorUserId?: string | Types.ObjectId } = {},
  ): Promise<SafeUserRecord> {
    const userId = toObjectId(id);

    await ensureAdminStatusLock();

    const updated = await runInTransaction(async (session: ClientSession) => {
      // Acquire the shared coordination lock inside the transaction so any
      // concurrent status change on another admin must serialize (write-conflict)
      // and retry against the committed state, not the pre-transaction snapshot.
      const lock = await SystemLock.findOneAndUpdate(
        { key: ADMIN_STATUS_LOCK_KEY },
        { $inc: { version: 1 } },
        { new: true, session },
      ).exec();
      if (!lock) {
        throw new AppError("Admin status lock is not initialized", HTTP_STATUS.SERVICE_UNAVAILABLE, {
          code: "ADMIN_STATUS_LOCK_MISSING",
        });
      }

      // Serialize against in-flight refresh rotation for this same user.
      // Refresh acquires the same per-user lock inside its transaction, so
      // suspension/deactivation and refresh cannot both commit a usable state.
      const userLockKey = `user-auth-state:${String(userId)}`;
      const existingLock = await SystemLock.findOne({ key: userLockKey }).select("_id").lean().session(session).exec();
      if (!existingLock) {
        try {
          await SystemLock.updateOne({ key: userLockKey }, { $setOnInsert: { key: userLockKey, version: 0 } }, { upsert: true, session }).exec();
        } catch (error) {
          if ((error as { code?: number }).code !== 11000) throw error;
        }
      }
      const userLock = await SystemLock.findOneAndUpdate(
        { key: userLockKey },
        { $inc: { version: 1 } },
        { new: true, session },
      ).exec();
      if (!userLock) {
        throw new AppError("Account state lock missing", HTTP_STATUS.SERVICE_UNAVAILABLE, { code: "AUTH_STATE_LOCK_MISSING" });
      }

      const existing = await User.findById(userId).session(session).exec();
      if (!existing) return null;

      if (existing.role === "admin" && existing.status === "active" && status !== "active") {
        const otherActiveAdmins = await User.countDocuments({
          _id: { $ne: userId },
          role: "admin",
          status: "active",
        }).session(session);

        if (otherActiveAdmins < 1) {
          throw new AppError("Cannot suspend or deactivate the last active admin account", HTTP_STATUS.CONFLICT, {
            code: "LAST_ACTIVE_ADMIN",
          });
        }
      }

      const update: Record<string, unknown> = {
        status,
        ...(options.actorUserId ? { updatedBy: toObjectId(options.actorUserId) } : {}),
      };

      if (status === "suspended") update.suspendedAt = new Date();
      if (status === "deactivated") update.deactivatedAt = new Date();
      if (status === "active") {
        update.suspendedAt = null;
        update.deactivatedAt = null;
      }

      // Security-sensitive status changes invalidate existing access/refresh sessions by version bump.
      const shouldBumpTokenVersion = existing.status !== status && status !== "active";
      const mongoUpdate = shouldBumpTokenVersion
        ? { $set: update, $inc: { tokenVersion: 1 } }
        : { $set: update };

      const updatedUser = await User.findByIdAndUpdate(userId, mongoUpdate, {
        new: true,
        runValidators: true,
        context: "query",
        session,
      })
        .select(SAFE_USER_PROJECTION)
        .lean<SafeUserRecord>()
        .exec();

      // When suspending/deactivating, revoke all active session families and sessions
      // in the SAME transaction as the status/tokenVersion change. This guarantees a
      // concurrent refresh cannot leave a usable replacement after suspension commits.
      if (updatedUser && shouldBumpTokenVersion) {
        const now = new Date();
        const reason = status === "suspended" ? "suspended" : "deactivated";
        await SessionFamily.updateMany(
          { userId, status: "active" },
          { $set: { status: "revoked", revokedAt: now, revokedReason: reason } },
          { session },
        ).exec();
        await AuthSession.updateMany(
          { userId, revokedAt: { $exists: false } },
          { $set: { revokedAt: now, revokedReason: reason } },
          { session },
        ).exec();
      }

      return updatedUser;
    });

    if (!updated) throw this.notFound();
    return updated;
  }

  async incrementTokenVersion(
    id: string | Types.ObjectId,
    options: UserServiceOptions = {},
  ): Promise<SafeUserRecord> {
    const updated = await User.findByIdAndUpdate(
      toObjectId(id),
      { $inc: { tokenVersion: 1 } },
      { new: true, session: options.session ?? null },
    )
      .select(SAFE_USER_PROJECTION)
      .lean<SafeUserRecord>()
      .exec();

    if (!updated) throw this.notFound();
    return updated;
  }

  async recordSuccessfulLogin(id: string | Types.ObjectId): Promise<SafeUserRecord> {
    const updated = await User.findByIdAndUpdate(
      toObjectId(id),
      {
        $set: { lastLoginAt: new Date(), failedLoginCount: 0 },
        $unset: { lockUntil: 1 },
      },
      { new: true },
    )
      .select(SAFE_USER_PROJECTION)
      .lean<SafeUserRecord>()
      .exec();

    if (!updated) throw this.notFound();
    return updated;
  }

  async recordFailedLoginAttempt(
    id: string | Types.ObjectId,
    now = new Date(),
  ): Promise<{ failedLoginCount: number; lockedUntil?: Date }> {
    const userId = toObjectId(id);

    const incremented = await User.findByIdAndUpdate(
      userId,
      { $inc: { failedLoginCount: 1 } },
      { new: true },
    )
      .select("failedLoginCount")
      .lean<{ failedLoginCount: number }>()
      .exec();

    if (!incremented) throw this.notFound();

    if (incremented.failedLoginCount < AUTH_LOCKOUT.maxFailedAttempts) {
      return { failedLoginCount: incremented.failedLoginCount };
    }

    const lockedUntil = new Date(now.getTime() + AUTH_LOCKOUT.lockDurationMs);
    await User.updateOne({ _id: userId }, { $set: { lockUntil: lockedUntil } }).exec();

    return { failedLoginCount: incremented.failedLoginCount, lockedUntil };
  }

  async applyPasswordResetInTransaction(input: {
    userId: string | Types.ObjectId;
    passwordHash: string;
    now: Date;
    session: ClientSession;
  }): Promise<SafeUserRecord | null> {
    const userId = toObjectId(input.userId);
    // Must load select:false credential fields so pre-validate/provider reconciliation
    // preserves linked Google identity and derives authProviders correctly.
    const existing = await User.findById(userId).select("+passwordHash +google").session(input.session).exec();
    if (!existing) return null;

    const providers = new Set(existing.authProviders ?? []);
    providers.add("local");
    if (existing.google?.googleId) providers.add("google");

    existing.passwordHash = input.passwordHash;
    existing.passwordChangedAt = input.now;
    existing.mustChangePassword = false;
    existing.failedLoginCount = 0;
    existing.set("lockUntil", undefined);
    existing.tokenVersion = (existing.tokenVersion ?? 0) + 1;
    existing.authProviders = Array.from(providers) as IUser["authProviders"];
    // Preserve role/status/profile/isEmailVerified/google/branch fields.

    await existing.save({ session: input.session });

    return User.findById(userId).select(SAFE_USER_PROJECTION).session(input.session).lean<SafeUserRecord>().exec();
  }

  async findByIdUnsafeInternal(id: string | Types.ObjectId): Promise<UserDocument | null> {
    // Internal escape hatch for future service-layer workflows (not for API responses).
    return User.findById(toObjectId(id)).exec();
  }

  private notFound(): AppError {
    return new AppError("User not found", HTTP_STATUS.NOT_FOUND, { code: "USER_NOT_FOUND" });
  }
}

export const userService = new UserService();


