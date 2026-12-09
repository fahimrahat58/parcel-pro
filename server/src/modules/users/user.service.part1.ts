import mongoose, { type ClientSession, type FilterQuery, type QueryOptions, Types } from "mongoose";
import { AUTH_LOCKOUT } from "../../constants/auth";
import { AppError } from "../../errors/AppError";
import { HTTP_STATUS } from "../../constants/http-status";
import { assertValidObjectId } from "../../utils/object-id";
import { normalizeEmail } from "../../utils/security";
import { runInTransaction } from "../../utils/mongo-transaction";
import { hashPassword } from "../../utils/password";
import { SystemLock } from "../system/system-lock.model";
import { SessionFamily } from "../sessions/session-family.model";
import { AuthSession } from "../sessions/session.model";
import { auditLogService } from "../audit/audit-log.service";
import { branchService } from "../branches/branch.service";
import { User } from "./user.model";
import type { IUser, UserDocument } from "./user.interface";
import type { UserRole, UserStatus } from "./user.constant";
import { USER_AUDIT_ACTIONS } from "./user.audit";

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

const toOptionalObjectId = (value: string | Types.ObjectId | undefined, fieldName: string) => {
  if (value === undefined) return undefined;
  return typeof value === "string" ? assertValidObjectId(value, fieldName) : value;
};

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
  await acquireLock(`${USER_AUTH_STATE_LOCK_PREFIX}${String(userId)}`, session, "AUTH_STATE_LOCK_MISSING");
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
