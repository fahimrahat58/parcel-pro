import { type FilterQuery, Types } from "mongoose";
import { HTTP_STATUS } from "../../constants/http-status";
import { AppError } from "../../errors/AppError";
import { assertValidObjectId } from "../../utils/object-id";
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

export class BranchService {
  async create(input: CreateBranchInput): Promise<SafeBranchRecord> {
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
      return safe;
    } catch (error) {
      if (isDuplicateKeyError(error)) throw conflict("BRANCH_CODE_CONFLICT");
      throw error;
    }
  }

  async findById(id: string | Types.ObjectId): Promise<SafeBranchRecord | null> {
    return Branch.findById(toBranchId(id))
      .select(SAFE_BRANCH_PROJECTION)
      .lean<SafeBranchRecord>()
      .exec();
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

  async update(id: string | Types.ObjectId, input: UpdateBranchInput): Promise<SafeBranchRecord> {
    const update: Record<string, unknown> = {};
    if (input.name !== undefined) update.name = input.name;
    if (input.code !== undefined) update.code = input.code;
    if (input.address !== undefined) update.address = input.address;
    if (input.district !== undefined) update.district = input.district;
    if (input.area !== undefined) update.area = input.area;
    if (input.phone !== undefined) update.phone = input.phone;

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
      return updated;
    } catch (error) {
      if (isDuplicateKeyError(error)) throw conflict("BRANCH_CODE_CONFLICT");
      throw error;
    }
  }

  async setStatus(id: string | Types.ObjectId, isActive: boolean): Promise<SafeBranchRecord> {
    const updated = await Branch.findByIdAndUpdate(
      toBranchId(id),
      { $set: { isActive } },
      { new: true, runValidators: true, context: "query" },
    )
      .select(SAFE_BRANCH_PROJECTION)
      .lean<SafeBranchRecord>()
      .exec();

    if (!updated) throw this.notFound();
    return updated;
  }

  async assertActiveBranchExists(id: string | Types.ObjectId): Promise<SafeBranchRecord> {
    const branch = await this.findById(id);
    if (!branch || !branch.isActive) {
      throw new AppError("Branch is not available", HTTP_STATUS.FORBIDDEN, {
        code: "BRANCH_NOT_ACTIVE",
      });
    }
    return branch;
  }

  private notFound(): AppError {
    return new AppError("Branch not found", HTTP_STATUS.NOT_FOUND, { code: "BRANCH_NOT_FOUND" });
  }
}

export const branchService = new BranchService();
