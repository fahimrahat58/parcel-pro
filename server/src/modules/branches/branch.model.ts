import { model, models, Schema, type CallbackError } from "mongoose";
import type { BranchModel, IBranch } from "./branch.interface";

const normalizeCode = (value: string): string => value.trim().toUpperCase();
const normalizeTrimmed = (value: unknown): string | undefined => {
  if (typeof value !== "string") return value as string | undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

const branchSchema = new Schema<IBranch, BranchModel>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 32,
    },
    address: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 500,
    },
    district: {
      type: String,
      trim: true,
      maxlength: 80,
      set: normalizeTrimmed,
    },
    area: {
      type: String,
      trim: true,
      maxlength: 80,
      set: normalizeTrimmed,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      set: normalizeTrimmed,
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
      index: false, // indexed via compound below
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

branchSchema.path("code").set(normalizeCode);

branchSchema.pre("validate", function (next) {
  try {
    if (typeof this.name === "string") this.name = this.name.trim();
    if (typeof this.code === "string") this.code = normalizeCode(this.code);
    if (typeof this.address === "string") this.address = this.address.trim();

    for (const field of ["district", "area", "phone"] as const) {
      const value = this[field];
      if (typeof value === "string" && value.trim() === "") {
        this.set(field, undefined);
      }
    }

    next();
  } catch (error) {
    next(error as CallbackError);
  }
});

branchSchema.index({ code: 1 }, { unique: true, name: "uniq_branches_code" });
branchSchema.index({ isActive: 1, district: 1 }, { name: "idx_branches_active_district" });
branchSchema.index({ createdAt: -1 }, { name: "idx_branches_created_at_desc" });

export const Branch =
  (models.Branch as BranchModel) || model<IBranch, BranchModel>("Branch", branchSchema);
