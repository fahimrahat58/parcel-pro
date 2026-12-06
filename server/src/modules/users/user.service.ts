import mongoose, { type ClientSession, type FilterQuery, type QueryOptions, Types } from "mongoose";
import { AUTH_LOCKOUT } from "../../constants/auth";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { assertValidObjectId } from "../../utils/object-id";
import { normalizeEmail } from "../../utils/security";
import { runInTransaction } from "../../utils/mongo-transaction";
import { SystemLock } from "../system/system-lock.model";
import { User } from "./user.model";
import type { IUser, UserDocument } from "./user.interface";
import type { UserRole, UserStatus } from "./user.constant";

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

  async findByEmailForAuth(email: string): Promise<SafeAuthUserRecord | null> {
    const normalized = normalizeEmail(email);
    return User.findOne({ email: normalized } as FilterQuery<IUser>)
      .select(
        `${SAFE_USER_PROJECTION} passwordHash failedLoginCount lockUntil google.googleId google.email google.emailVerified google.linkedAt`,
      )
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
      // Acquire the shared coordination lock inside the transaction. Concurrent
      // status changes write this same document and therefore conflict/retry,
      // so the active-admin count below always reflects the other's commit.
      const lock = await SystemLock.findOneAndUpdate(
        { key: ADMIN_STATUS_LOCK_KEY },
        { $inc: { version: 1 } },
        { new: true, session },
      ).exec();
      if (!lock) {
        throw new AppError(
          "Admin status coordination lock unavailable; refusing unsafe status change",
          HTTP_STATUS.SERVICE_UNAVAILABLE,
          { code: "ADMIN_STATUS_LOCK_UNAVAILABLE" },
        );
      }

      const existing = await User.findById(userId)
        .select("_id role status")
        .session(session)
        .lean<{ _id: Types.ObjectId; role: UserRole; status: UserStatus }>()
        .exec();
      if (!existing) throw this.notFound();

      // Preserve last-active-admin protection for future status-changing workflows.
      if (existing.role === "admin" && existing.status === "active" && status !== "active") {
        const otherActiveAdmins = await User.countDocuments({
          _id: { $ne: userId },
          role: "admin",
          status: "active",
        })
          .session(session)
          .exec();
        if (otherActiveAdmins < 1) {
          throw new AppError("Cannot deactivate or suspend the last active admin", HTTP_STATUS.CONFLICT, {
            code: "LAST_ACTIVE_ADMIN_PROTECTED",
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

      return User.findByIdAndUpdate(userId, mongoUpdate, {
        new: true,
        runValidators: true,
        context: "query",
        session,
      })
        .select(SAFE_USER_PROJECTION)
        .lean<SafeUserRecord>()
        .exec();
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

  async findByIdUnsafeInternal(id: string | Types.ObjectId): Promise<UserDocument | null> {
    // Internal escape hatch for future service-layer workflows (not for API responses).
    return User.findById(toObjectId(id)).exec();
  }

  private notFound(): AppError {
    return new AppError("User not found", HTTP_STATUS.NOT_FOUND, { code: "USER_NOT_FOUND" });
  }
}

export const userService = new UserService();
