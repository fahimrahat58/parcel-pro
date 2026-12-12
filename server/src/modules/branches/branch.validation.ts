import { z } from "zod";
import { BRANCH_SORT_FIELDS } from "./branch.constant";

const objectIdSchema = z.string().trim().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid ObjectId");

const nameSchema = z.string().trim().min(2, "Name must be at least 2 characters").max(120, "Name must be at most 120 characters");
const codeSchema = z
  .string()
  .trim()
  .min(2, "Code must be at least 2 characters")
  .max(32, "Code must be at most 32 characters")
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, "Code may contain letters, numbers, hyphens, and underscores")
  .transform((v) => v.toUpperCase());
const addressSchema = z.string().trim().min(3, "Address must be at least 3 characters").max(500, "Address must be at most 500 characters");
const districtSchema = z.string().trim().min(1).max(80).optional();
const areaSchema = z.string().trim().min(1).max(80).optional();
const phoneSchema = z.string().trim().min(5, "Phone must be at least 5 characters").max(30, "Phone must be at most 30 characters").optional();

export const branchIdParamsSchema = z.strictObject({
  id: objectIdSchema,
});

export const createBranchSchema = z.strictObject({
  name: nameSchema,
  code: codeSchema,
  address: addressSchema,
  district: districtSchema,
  area: areaSchema,
  phone: phoneSchema,
  isActive: z.boolean().optional(),
});

export const updateBranchSchema = z
  .strictObject({
    name: nameSchema.optional(),
    code: codeSchema.optional(),
    address: addressSchema.optional(),
    district: districtSchema.optional(),
    area: areaSchema.optional(),
    phone: phoneSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const updateBranchStatusSchema = z.strictObject({
  isActive: z.boolean(),
});

const booleanQuerySchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

export const listBranchesQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(BRANCH_SORT_FIELDS).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  isActive: booleanQuerySchema.optional(),
  district: z.string().trim().min(1).max(80).optional(),
  search: z.string().trim().min(1).max(120).optional(),
});

// Public directory: active branches only, no isActive toggle exposed.
export const listPublicBranchesQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  sortBy: z.enum(["name", "code", "district", "area", "createdAt"] as const).default("name"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  district: z.string().trim().min(1).max(80).optional(),
  search: z.string().trim().min(1).max(120).optional(),
});

export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;
export type UpdateBranchStatusInput = z.infer<typeof updateBranchStatusSchema>;
export type ListBranchesQuery = z.infer<typeof listBranchesQuerySchema>;
export type ListPublicBranchesQuery = z.infer<typeof listPublicBranchesQuerySchema>;
