import { type ClientSession, type FilterQuery, Types } from "mongoose";
import { HTTP_STATUS } from "../../constants/http-status";
import { AppError } from "../../errors/AppError";
import { assertValidObjectId } from "../../utils/object-id";
import { auditLogService } from "../audit/audit-log.service";
import { BRANCH_AUDIT_ACTIONS } from "./branch.audit";
import { Branch } from "./branch.model";
import type { IBranch, BranchListFilters, BranchPagination } from "./branch.interface";
import type { CreateBranchInput, UpdateBranchInput } from "./branch.validation";

const SAFE_BRANCH_PROJECTION =
  "_id name code address district area phone isActive createdAt updatedAt";

export type SafeBranchRecord = Pick<
  IBranch,
  "name" | "code" | "address" | "district" | "area" | "phone" | "isActive" | "createdAt" | "updatedAt"
> & { _id: Types.ObjectId };

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;

const toBranchId = (id: string | Types.ObjectId): Types.ObjectId =>
  typeof id === "string" ? assertValidObjectId(id, "id") : id;

const conflict = (code: string): AppError =>
  new AppError("Branch code already exists", HTTP_STATUS.CONFLICT, { code });

export interface BranchServiceOptions {
  session?: ClientSession;
}

export interface BranchActorContext {
  actorUserId?: string | Types.ObjectId;
  actorRole?: string;
  ip?: string;
  userAgent?: string;
}

const toAuditMetadata = (branch: SafeBranchRecord): Record<string, unknown> => ({
  branchId: String(branch._id),
  code: branch.code,
  name: branch.name,
  isActive: branch.isActive,
  ...(branch.district !== undefined ? { district: branch.district } : {}),
  ...(branch.area !== undefined ? { area: branch.area } : {}),
  ...(branch.phone !== undefined ? { phone: branch.phone } : {}),
});

export class BranchService {
  async create(input: CreateBranchInput, actor: BranchActorContext = {}): Promise<SafeBranchRecord> {
    try {
      const doc = await Branch.create({
        name: input.name,
        code: input.code,
        address: input.address,
        ...(input.district ? { district: input.district } : {}),
        ...(input.area ? { area: input.area } : {}),
        ...(input.phone ? { phone: input.phone } : {}),
        isActive: input.isActive ?? true,
      });

      const safe = await this.findById(doc._id);
      if (!safe) {
        throw new AppError("Failed to load created branch", HTTP_STATUS.INTERNAL_SERVER_ERROR, {
          code: "BRANCH_CREATE_READBACK_FAILED",
        });
      }

      await auditLogService.create({
        action: BRANCH_AUDIT_ACTIONS.created,
        ...(actor.actorUserId ? { actorUserId: actor.actorUserId } : {}),
        ...(actor.actorRole ? { actorRole: actor.actorRole } : {}),
        entityType: "branch",
        entityId: safe._id,
        branchId: safe._id,
        summary: "Branch created",
        metadata: toAuditMetadata(safe),
        ...(actor.ip ? { ip: actor.ip } : {}),
        ...(actor.userAgent ? { userAgent: actor.userAgent } : {}),
      });

      return safe;
    } catch (error) {
      if (isDuplicateKeyError(error)) throw conflict("BRANCH_CODE_CONFLICT");
      throw error;
    }
  }

  async findById(id: string | Types.ObjectId, options: BranchServiceOptions = {}): Promise<SafeBranchRecord | null> {
    const objectId = toBranchId(id);
    const query = Branch.findById(objectId).select(SAFE_BRANCH_PROJECTION);
    if (options.session) query.session(options.session);
    return query.lean<SafeBranchRecord>().exec();
  }

  async list(filters: BranchListFilters, pagination: BranchPagination) {
    const query: FilterQuery<IBranch> = {};

    if (filters.isActive !== undefined) query.isActive = filters.isActive;
    if (filters.district) query.district = filters.district;

    if (filters.search) {
      const pattern = new RegExp(escapeRegex(filters.search.trim()), "i");
      query.$or = [{ name: pattern }, { code: pattern }, { district: pattern }, { area: pattern }];
    }

    const sort: Record<string, 1 | -1> = {
      [pagination.sortBy]: pagination.sortOrder === "asc" ? 1 : -1,
      _id: pagination.sortOrder === "asc" ? 1 : -1,
    };

    const skip = (pagination.page - 1) * pagination.limit;
    const [items, total] = await Promise.all([
      Branch.find(query)
        .select(SAFE_BRANCH_PROJECTION)
        .sort(sort)
        .skip(skip)
        .limit(pagination.limit)
        .lean<SafeBranchRecord[]>()
        .exec(),
      Branch.countDocuments(query).exec(),
    ]);

    return {
      items,
      meta: {
        page: pagination.page,
        limit: pagination.limit,
        total,
        totalPages: Math.ceil(total / pagination.limit) || 1,
        sortBy: pagination.sortBy,
        sortOrder: pagination.sortOrder,
      },
    };
  }

  async update(
    id: string | Types.ObjectId,
    input: UpdateBranchInput,
    actor: BranchActorContext = {},
  ): Promise<SafeBranchRecord> {
    const update: Record<string, unknown> = {};
    const changedFields: string[] = [];
    if (input.name !== undefined) {
      update.name = input.name;
      changedFields.push("name");
    }
    if (input.code !== undefined) {
      update.code = input.code;
      changedFields.push("code");
    }
    if (input.address !== undefined) {
      update.address = input.address;
      changedFields.push("address");
    }
    if (input.district !== undefined) {
      update.district = input.district;
      changedFields.push("district");
    }
    if (input.area !== undefined) {
      update.area = input.area;
      changedFields.push("area");
    }
    if (input.phone !== undefined) {
      update.phone = input.phone;
      changedFields.push("phone");
    }

    try {
      const updated = await Branch.findByIdAndUpdate(
        toBranchId(id),
        { $set: update },
        { new: true, runValidators: true, context: "query" },
      )
        .select(SAFE_BRANCH_PROJECTION)
        .lean<SafeBranchRecord>()
        .exec();

      if (!updated) throw this.notFound();

      await auditLogService.create({
        action: BRANCH_AUDIT_ACTIONS.updated,
        ...(actor.actorUserId ? { actorUserId: actor.actorUserId } : {}),
        ...(actor.actorRole ? { actorRole: actor.actorRole } : {}),
        entityType: "branch",
        entityId: updated._id,
        branchId: updated._id,
        summary: "Branch updated",
        metadata: {
          ...toAuditMetadata(updated),
          changedFields,
        },
        ...(actor.ip ? { ip: actor.ip } : {}),
        ...(actor.userAgent ? { userAgent: actor.userAgent } : {}),
      });

      return updated;
    } catch (error) {
      if (isDuplicateKeyError(error)) throw conflict("BRANCH_CODE_CONFLICT");
      throw error;
    }
  }

  async setStatus(
    id: string | Types.ObjectId,
    isActive: boolean,
    actor: BranchActorContext = {},
  ): Promise<SafeBranchRecord> {
    const updated = await Branch.findByIdAndUpdate(
      toBranchId(id),
      { $set: { isActive } },
      { new: true, runValidators: true, context: "query" },
    )
      .select(SAFE_BRANCH_PROJECTION)
      .lean<SafeBranchRecord>()
      .exec();

    if (!updated) throw this.notFound();

    await auditLogService.create({
      action: BRANCH_AUDIT_ACTIONS.statusChanged,
      ...(actor.actorUserId ? { actorUserId: actor.actorUserId } : {}),
      ...(actor.actorRole ? { actorRole: actor.actorRole } : {}),
      entityType: "branch",
      entityId: updated._id,
      branchId: updated._id,
      summary: "Branch status updated",
      metadata: {
        ...toAuditMetadata(updated),
        newStatus: isActive ? "active" : "inactive",
      },
      ...(actor.ip ? { ip: actor.ip } : {}),
      ...(actor.userAgent ? { userAgent: actor.userAgent } : {}),
    });

    return updated;
  }

  /**
   * Legacy helper (not used by operator auth). Kept for P3-H.1 compatibility.
   * P3-H.2 operator auth uses assertActiveBranchForOperatorAuth() for fail-closed,
   * contract-specific validation.
   */
  async assertActiveBranchExists(id: string | Types.ObjectId): Promise<SafeBranchRecord> {
    const branch = await this.findById(id);
    if (!branch || !branch.isActive) {
      throw new AppError("Branch is not available", HTTP_STATUS.FORBIDDEN, {
        code: "BRANCH_NOT_ACTIVE",
      });
    }
    return branch;
  }

  /**
   * Auth-facing branch validation for operator login/refresh/middleware.
   * Fail-closed: invalid/missing/inactive branch or lookup failure denies access.
   * Distinguishes assignment/validity states while keeping messages safe.
   */
  async assertActiveBranchForOperatorAuth(
    id: string | Types.ObjectId,
    options: BranchServiceOptions = {},
  ): Promise<SafeBranchRecord> {
    let objectId: Types.ObjectId;
    try {
      objectId = typeof id === "string" ? assertValidObjectId(id, "branchId") : id;
    } catch (error) {
      if (error instanceof AppError && error.code === "INVALID_ID") {
        throw new AppError("Operator branch assignment is invalid", HTTP_STATUS.FORBIDDEN, {
          code: "OPERATOR_BRANCH_INVALID",
        });
      }
      throw new AppError("Operator branch validation is unavailable", HTTP_STATUS.FORBIDDEN, {
        code: "OPERATOR_BRANCH_VALIDATION_UNAVAILABLE",
      });
    }

    let branch: SafeBranchRecord | null;
    try {
      const query = Branch.findById(objectId).select(SAFE_BRANCH_PROJECTION);
      if (options.session) query.session(options.session);
      branch = await query.lean<SafeBranchRecord>().exec();
    } catch {
      // Fail closed without leaking DB/internal errors.
      throw new AppError("Operator branch validation is unavailable", HTTP_STATUS.FORBIDDEN, {
        code: "OPERATOR_BRANCH_VALIDATION_UNAVAILABLE",
      });
    }

    if (!branch) {
      throw new AppError("Operator branch assignment is invalid", HTTP_STATUS.FORBIDDEN, {
        code: "OPERATOR_BRANCH_INVALID",
      });
    }

    if (!branch.isActive) {
      throw new AppError("Operator branch is inactive", HTTP_STATUS.FORBIDDEN, {
        code: "OPERATOR_BRANCH_INACTIVE",
      });
    }

    return branch;
  }

  private notFound(): AppError {
    return new AppError("Branch not found", HTTP_STATUS.NOT_FOUND, { code: "BRANCH_NOT_FOUND" });
  }
}

export const branchService = new BranchService();
