import { Schema, model, models, type CallbackError } from "mongoose";
import { AUTH_PROVIDERS, USER_ROLES, USER_STATUSES } from "./user.constant";
import type { IUser, IUserGoogleIdentity, UserModel } from "./user.interface";

const normalizeEmail = (value: string): string => value.trim().toLowerCase();

const normalizeOptionalPhone = (value: unknown): string | undefined => {
  if (typeof value !== "string") return value as string | undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

const googleIdentitySchema = new Schema<IUserGoogleIdentity>(
  {
    googleId: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    emailVerified: { type: Boolean, default: false },
    linkedAt: { type: Date },
  },
  { _id: false },
);

const userSchema = new Schema<IUser, UserModel>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      // Normalization is enforced by setter + validator; uniqueness is enforced by index.
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      set: normalizeOptionalPhone,
    },
    passwordHash: {
      type: String,
      select: false, // never returned by default
    },
    role: {
      type: String,
      enum: USER_ROLES,
      required: true,
      default: "customer",
      index: true,
    },
    status: {
      type: String,
      enum: USER_STATUSES,
      required: true,
      default: "active",
      index: true,
    },
    branchId: {
      type: Schema.Types.ObjectId,
      ref: "Branch",
      // Optional for now (Branch CRUD/validation is Phase 04 dependency).
      // Phase 03 services must still block operator provisioning without a valid active branch.
    },
    google: {
      type: googleIdentitySchema,
      select: false,
    },
    authProviders: {
      type: [{ type: String, enum: AUTH_PROVIDERS }],
      required: true,
      default: [],
      validate: {
        validator: (value: string[]) => Array.isArray(value) && value.length > 0,
        message: "At least one auth provider is required",
      },
    },
    isEmailVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    tokenVersion: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    lastLoginAt: { type: Date },
    passwordChangedAt: { type: Date },
    failedLoginCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    lockUntil: { type: Date },
    mustChangePassword: {
      type: Boolean,
      required: true,
      default: false,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
    suspendedAt: { type: Date },
    deactivatedAt: { type: Date },
    profileImageUrl: { type: String, trim: true, maxlength: 300000 },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

userSchema.path("email").set(normalizeEmail);

userSchema.pre("validate", function (next) {
  try {
    if (this.email) {
      this.email = normalizeEmail(this.email);
    }

    // Defensive normalization: setter handles normal assignment/cast; this catches any edge path.
    if (typeof this.phone === "string" && this.phone.trim() === "") {
      this.set("phone", undefined);
    }

    // Enforce role/branch invariant at schema level (service layer will also enforce).
    if (this.role === "operator") {
      // branchId is optional in schema for Phase 03 sequencing, but operator provisioning
      // must be blocked by service logic until a valid active branch is provided.
    } else if (this.branchId) {
      this.invalidate("branchId", "branchId is allowed only for operator accounts");
    }

    // Ensure at least one auth mechanism exists.
    const hasLocal = Boolean(this.passwordHash);
    const hasGoogle = Boolean(this.google?.googleId);
    if (!hasLocal && !hasGoogle) {
      this.invalidate("passwordHash", "User must have a passwordHash or a linked Google account");
    }

    // Keep authProviders aligned with actual credentials/identities.
    const providers = new Set(this.authProviders ?? []);
    if (hasLocal) providers.add("local");
    if (hasGoogle) providers.add("google");
    if (!hasLocal) providers.delete("local");
    if (!hasGoogle) providers.delete("google");
    this.authProviders = Array.from(providers) as IUser["authProviders"];

    if (this.google?.email) {
      this.google.email = normalizeEmail(this.google.email);
    }

    next();
  } catch (error) {
    next(error as CallbackError);
  }
});

// Indexes
userSchema.index({ email: 1 }, { unique: true, name: "uniq_users_email" });
userSchema.index(
  { "google.googleId": 1 },
  { unique: true, sparse: true, name: "uniq_users_google_id_sparse" },
);
userSchema.index({ phone: 1 }, { unique: true, sparse: true, name: "uniq_users_phone_sparse" });
userSchema.index({ role: 1, status: 1 }, { name: "idx_users_role_status" });
userSchema.index({ branchId: 1, role: 1 }, { sparse: true, name: "idx_users_branch_role_sparse" });
userSchema.index({ createdAt: -1 }, { name: "idx_users_created_at_desc" });

export const User = (models.User as UserModel) || model<IUser, UserModel>("User", userSchema);
