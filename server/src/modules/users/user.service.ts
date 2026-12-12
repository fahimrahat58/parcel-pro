import mongoose, { type ClientSession, type FilterQuery, type QueryOptions, Types } from "mongoose";
import { AUTH_LOCKOUT } from "../../constants/auth";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { assertValidObjectId } from "../../utils/object-id";
import { normalizeEmail } from "../../utils/security";
import { runInTransaction } from "../../utils/mongo-transaction";
import { hashPassword } from "../../utils/password";
import { auditLogService } from "../audit/audit-log.service";
import { branchService } from "../branches/branch.service";
import { SystemLock } from "../system/system-lock.model";
import { SessionFamily } from "../sessions/session-family.model";
import { AuthSession } from "../sessions/session.model";
import { User } from "./user.model";
import type { IUser, UserDocument } from "./user.interface";
import type { UserRole, UserStatus } from "./user.constant";
import { USER_AUDIT_ACTIONS } from "./user.audit";

const SAFE_USER_PROJECTION =
  "_id name email phone role status branchId authProviders isEmailVerified mustChangePassword lastLoginAt profileImageUrl createdAt updatedAt tokenVersion";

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
  | "profileImageUrl"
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

export interface CreateAdminManagedUserInput {
  name: string;
  email: string;
  phone?: string;
  role: Extract<UserRole, "operator" | "admin">;
  branchId?: string;
  password: string;
  mustChangePassword?: boolean;
  actorUserId: string | Types.ObjectId;
  actorRole: UserRole;
  ip?: string;
  userAgent?: string;
}

export interface UpdateAllowedProfileFieldsInput {
  name?: string;
  phone?: string;
}

export interface UserServiceOptions {
  session?: QueryOptions["session"];
}

export interface UserListFilters {
  role?: UserRole;
  status?: UserStatus;
  branchId?: string;
  search?: string;
}

export interface UserListPagination {
  page: number;
  limit: number;
  sortBy: "createdAt" | "updatedAt" | "name" | "email" | "role" | "status" | "lastLoginAt";
  sortOrder: "asc" | "desc";
}

const toObjectId = (id: string | Types.ObjectId): Types.ObjectId =>
  typeof id === "string" ? assertValidObjectId(id, "userId") : id;

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;

// Serializes admin status transitions so two concurrent demotions cannot each
// observe the other admin as active and both commit, leaving zero active admins.
const ADMIN_STATUS_LOCK_KEY = "admin-status-change";
const USER_AUTH_STATE_LOCK_PREFIX = "user-auth-state:";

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

const ensureLockDoc = async (key: string, session: ClientSession): Promise<void> => {
  const existing = await SystemLock.findOne({ key }).select("_id").lean().session(session).exec();
  if (existing) return;
  try {
    await SystemLock.updateOne({ key }, { $setOnInsert: { key, version: 0 } }, { upsert: true, session }).exec();
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
};

const acquireLock = async (key: string, session: ClientSession, code: string): Promise<void> => {
  await ensureLockDoc(key, session);
  const lock = await SystemLock.findOneAndUpdate({ key }, { $inc: { version: 1 } }, { new: true, session }).exec();
  if (!lock) {
    throw new AppError("Account state lock missing", HTTP_STATUS.SERVICE_UNAVAILABLE, { code });
  }
};

const acquireAdminStatusLock = async (session: ClientSession): Promise<void> => {
  await acquireLock(ADMIN_STATUS_LOCK_KEY, session, "ADMIN_STATUS_LOCK_MISSING");
};

const acquireUserAuthStateLock = async (userId: Types.ObjectId, session: ClientSession): Promise<void> => {
  await acquireLock(USER_AUTH_STATE_LOCK_PREFIX + String(userId), session, "AUTH_STATE_LOCK_MISSING");
};

const validateOperatorBranchAssignment = async (
  branchId: string | Types.ObjectId,
  session: ClientSession,
): Promise<Types.ObjectId> => {
  const branchObjectId = assertValidObjectId(String(branchId), "branchId");
  await branchService.assertActiveBranchForOperatorAuth(branchObjectId, { session });
  return branchObjectId;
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

  async updateOwnProfile(
    id: string | Types.ObjectId,
    input: { name?: string; phone?: string | null; profileImageUrl?: string | null },
  ): Promise<SafeUserRecord> {
    const userId = toObjectId(id);
    const setData: Record<string, unknown> = {};
    const unsetData: Record<string, 1> = {};

    if (input.name !== undefined) setData.name = input.name;
    if (input.phone !== undefined) {
      if (input.phone === null || input.phone.trim() === "") unsetData.phone = 1;
      else setData.phone = input.phone.trim();
    }
    if (input.profileImageUrl !== undefined) {
      if (input.profileImageUrl === null || input.profileImageUrl.trim() === "") unsetData.profileImageUrl = 1;
      else setData.profileImageUrl = input.profileImageUrl.trim();
    }

    if (Object.keys(setData).length === 0 && Object.keys(unsetData).length === 0) {
      const existing = await this.findById(userId);
      if (!existing) throw this.notFound();
      return existing;
    }

    const update: Record<string, unknown> = {};
    if (Object.keys(setData).length) update.$set = setData;
    if (Object.keys(unsetData).length) update.$unset = unsetData;

    const updated = await User.findOneAndUpdate(
      { _id: userId, role: "customer", status: "active" },
      update,
      { new: true, runValidators: true, context: "query" },
    )
      .select(SAFE_USER_PROJECTION)
      .lean<SafeUserRecord>()
      .exec();

    if (!updated) throw this.notFound();
    return updated;
  }

  async getAdminUserById(id: string | Types.ObjectId): Promise<SafeUserRecord> {
    const user = await this.findById(id);
    if (!user) throw this.notFound();
    return user;
  }

  async listAdminUsers(
    filters: UserListFilters,
    pagination: UserListPagination,
  ): Promise<{
    items: SafeUserRecord[];
    meta: {
      page: number;
      limit: number;
      total: number;
      pages: number;
      sortBy: UserListPagination["sortBy"];
      sortOrder: UserListPagination["sortOrder"];
    };
  }> {
    const query: FilterQuery<IUser> = {};

    if (filters.role) query.role = filters.role;
    if (filters.status) query.status = filters.status;
    if (filters.branchId) {
      query.branchId = assertValidObjectId(filters.branchId, "branchId");
    }

    if (filters.search) {
      const pattern = new RegExp(escapeRegex(filters.search.trim()), "i");
      // Approved searchable fields only; escaped input prevents regex injection.
      query.$or = [{ name: pattern }, { email: pattern }, { phone: pattern }];
    }

    const sortDirection: 1 | -1 = pagination.sortOrder === "asc" ? 1 : -1;
    const sort: Record<string, 1 | -1> = {
      [pagination.sortBy]: sortDirection,
      _id: sortDirection,
    };

    const skip = (pagination.page - 1) * pagination.limit;
    const [items, total] = await Promise.all([
      User.find(query)
        .select(SAFE_USER_PROJECTION)
        .sort(sort)
        .skip(skip)
        .limit(pagination.limit)
        .lean<SafeUserRecord[]>()
        .exec(),
      User.countDocuments(query).exec(),
    ]);

    return {
      items,
      meta: {
        page: pagination.page,
        limit: pagination.limit,
        total,
        pages: Math.ceil(total / pagination.limit) || 1,
        sortBy: pagination.sortBy,
        sortOrder: pagination.sortOrder,
      },
    };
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

  async createAdminManagedUser(input: CreateAdminManagedUserInput): Promise<SafeUserRecord> {
    const actorUserId = toObjectId(input.actorUserId);
    const normalizedEmail = normalizeEmail(input.email);
    const normalizedPhone = input.phone?.trim() || undefined;

    if (input.role === "admin" && input.branchId) {
      throw new AppError("Admin accounts cannot be assigned to a branch", HTTP_STATUS.BAD_REQUEST, {
        code: "BRANCH_ASSIGNMENT_ROLE_INVALID",
      });
    }
    if (input.role === "operator" && !input.branchId) {
      throw new AppError("Operator branch assignment is required", HTTP_STATUS.FORBIDDEN, {
        code: "OPERATOR_BRANCH_REQUIRED",
      });
    }

    const passwordHash = await hashPassword(input.password);

    const created = await runInTransaction(async (session: ClientSession) => {
      const branchObjectId =
        input.role === "operator" && input.branchId
          ? await validateOperatorBranchAssignment(input.branchId, session)
          : undefined;

      const [doc] = await User.create(
        [
          {
            name: input.name.trim(),
            email: normalizedEmail,
            ...(normalizedPhone ? { phone: normalizedPhone } : {}),
            passwordHash,
            role: input.role,
            status: "active",
            ...(branchObjectId ? { branchId: branchObjectId } : {}),
            authProviders: ["local"],
            isEmailVerified: false,
            mustChangePassword: input.mustChangePassword ?? true,
            failedLoginCount: 0,
            tokenVersion: 0,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          },
        ],
        { session },
      );

      if (!doc) {
        throw new AppError("Failed to create user", HTTP_STATUS.INTERNAL_SERVER_ERROR, { code: "USER_CREATE_FAILED" });
      }

      const safe = await User.findById(doc._id).select(SAFE_USER_PROJECTION).session(session).lean<SafeUserRecord>().exec();
      if (!safe) {
        throw new AppError("Failed to load created user", HTTP_STATUS.INTERNAL_SERVER_ERROR, {
          code: "USER_CREATE_READBACK_FAILED",
        });
      }

      await auditLogService.create({
        action: USER_AUDIT_ACTIONS.created,
        actorUserId,
        actorRole: input.actorRole,
        entityType: "user",
        entityId: safe._id,
        summary: "Admin-managed user created",
        metadata: {
          targetRole: safe.role,
          targetStatus: safe.status,
          ...(safe.branchId ? { branchId: String(safe.branchId) } : {}),
          authProviders: [...safe.authProviders],
          mustChangePassword: safe.mustChangePassword,
        },
        ...(input.ip ? { ip: input.ip } : {}),
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
        session,
      });

      return safe;
    }).catch((error) => {
      if (isDuplicateKeyError(error)) {
        throw new AppError("Email already exists", HTTP_STATUS.CONFLICT, { code: "EMAIL_ALREADY_EXISTS" });
      }
      throw error;
    });

    return created;
  }

  async assignOperatorBranch(input: {
    userId: string | Types.ObjectId;
    branchId: string | Types.ObjectId;
    actorUserId: string | Types.ObjectId;
    actorRole: UserRole;
    ip?: string;
    userAgent?: string;
  }): Promise<SafeUserRecord> {
    const userId = toObjectId(input.userId);
    const actorUserId = toObjectId(input.actorUserId);

    const updated = await runInTransaction(async (session: ClientSession) => {
      await acquireUserAuthStateLock(userId, session);

      const existing = await User.findById(userId).session(session).exec();
      if (!existing) return null;

      if (existing.role !== "operator") {
        throw new AppError("Branch assignment is only allowed for operator accounts", HTTP_STATUS.CONFLICT, {
          code: "BRANCH_ASSIGNMENT_ROLE_INVALID",
        });
      }

      const branchObjectId = await validateOperatorBranchAssignment(input.branchId, session);
      const currentBranchId = existing.branchId ? String(existing.branchId) : undefined;
      const nextBranchId = String(branchObjectId);

      if (currentBranchId === nextBranchId) {
        const safe = await this.findById(userId, { session });
        if (!safe) throw this.notFound();
        return safe;
      }

      existing.branchId = branchObjectId;
      existing.updatedBy = actorUserId;
      existing.tokenVersion = (existing.tokenVersion ?? 0) + 1;
      await existing.save({ session });

      const now = new Date();
      await SessionFamily.updateMany(
        { userId, status: "active" },
        { $set: { status: "revoked", revokedAt: now, revokedReason: "admin_action" } },
        { session },
      ).exec();
      await AuthSession.updateMany(
        { userId, revokedAt: { $exists: false } },
        { $set: { revokedAt: now, revokedReason: "admin_action" } },
        { session },
      ).exec();

      const safe = await User.findById(userId).select(SAFE_USER_PROJECTION).session(session).lean<SafeUserRecord>().exec();
      if (!safe) {
        throw new AppError("Failed to load updated user", HTTP_STATUS.INTERNAL_SERVER_ERROR, {
          code: "USER_UPDATE_READBACK_FAILED",
        });
      }

      await auditLogService.create({
        action: USER_AUDIT_ACTIONS.branchAssigned,
        actorUserId,
        actorRole: input.actorRole,
        entityType: "user",
        entityId: userId,
        summary: "Operator branch assignment updated",
        metadata: {
          ...(currentBranchId ? { previousBranchId: currentBranchId } : {}),
          newBranchId: nextBranchId,
          tokenVersionIncremented: true,
          sessionsRevoked: true,
        },
        ...(input.ip ? { ip: input.ip } : {}),
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
        session,
      });

      return safe;
    });

    if (!updated) throw this.notFound();
    return updated;
  }

  async updateAccountStatus(
    id: string | Types.ObjectId,
    status: UserStatus,
    options: { actorUserId?: string | Types.ObjectId; actorRole?: UserRole; ip?: string; userAgent?: string } = {},
  ): Promise<SafeUserRecord> {
    const userId = toObjectId(id);

    await ensureAdminStatusLock();

    const updated = await runInTransaction(async (session: ClientSession) => {
      await acquireAdminStatusLock(session);
      await acquireUserAuthStateLock(userId, session);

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

      if (existing.role === "operator" && status === "active" && existing.status !== "active") {
        if (!existing.branchId) {
          throw new AppError("Operator branch assignment is required", HTTP_STATUS.FORBIDDEN, {
            code: "OPERATOR_BRANCH_REQUIRED",
          });
        }
        await validateOperatorBranchAssignment(existing.branchId, session);
      }

      const previousStatus = existing.status;
      const statusChanged = previousStatus !== status;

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

      if (updatedUser && statusChanged) {
        await auditLogService.create({
          action: USER_AUDIT_ACTIONS.statusChanged,
          ...(options.actorUserId ? { actorUserId: toObjectId(options.actorUserId) } : {}),
          ...(options.actorRole ? { actorRole: options.actorRole } : {}),
          entityType: "user",
          entityId: userId,
          summary: "User account status updated",
          metadata: {
            previousStatus,
            newStatus: status,
            tokenVersionIncremented: shouldBumpTokenVersion,
            sessionsRevoked: shouldBumpTokenVersion,
          },
          ...(options.ip ? { ip: options.ip } : {}),
          ...(options.userAgent ? { userAgent: options.userAgent } : {}),
          session,
        });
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


