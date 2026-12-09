import { z } from "zod";
import { AUTH_CONSTANTS } from "../../constants/auth";
import { USER_ROLES, USER_STATUSES } from "./user.constant";

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Must be a valid ObjectId");

const normalizedEmailSchema = z
  .string()
  .trim()
  .min(1, "Email is required")
  .max(254, "Email must be at most 254 characters")
  .toLowerCase()
  .pipe(z.email("Invalid email address"));

const nameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(100, "Name must be at most 100 characters");

const phoneSchema = z
  .string()
  .trim()
  .min(5, "Phone must be at least 5 characters")
  .max(30, "Phone must be at most 30 characters");

const passwordSchema = z
  .string()
  .min(
    AUTH_CONSTANTS.minPasswordLength,
    `Password must be at least ${AUTH_CONSTANTS.minPasswordLength} characters`,
  )
  .max(
    AUTH_CONSTANTS.maxPasswordLength,
    `Password must be at most ${AUTH_CONSTANTS.maxPasswordLength} characters`,
  );

export const userIdParamsSchema = z.strictObject({
  id: objectIdSchema,
});

export const createAdminManagedUserSchema = z
  .strictObject({
    name: nameSchema,
    email: normalizedEmailSchema,
    phone: phoneSchema.optional(),
    role: z.enum(["operator", "admin"]),
    branchId: objectIdSchema.optional(),
    password: passwordSchema,
    mustChangePassword: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.role === "operator" && !value.branchId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["branchId"],
        message: "branchId is required for operator accounts",
      });
    }
    if (value.role === "admin" && value.branchId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["branchId"],
        message: "branchId is not allowed for admin accounts",
      });
    }
  });

export const updateUserStatusSchema = z.strictObject({
  status: z.enum(USER_STATUSES),
});

export const assignOperatorBranchSchema = z.strictObject({
  branchId: objectIdSchema,
});

const booleanOrUndefined = z.undefined();

export const listUsersQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(["createdAt", "updatedAt", "name", "email", "role", "status", "lastLoginAt"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  role: z.enum(USER_ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  branchId: objectIdSchema.optional(),
  search: z.string().trim().min(1).max(120).optional(),
});

export type CreateAdminManagedUserInput = z.infer<typeof createAdminManagedUserSchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type AssignOperatorBranchInput = z.infer<typeof assignOperatorBranchSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type UserIdParams = z.infer<typeof userIdParamsSchema>;
