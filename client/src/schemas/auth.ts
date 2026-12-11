import { z } from "zod";

export const emailSchema = z.string().trim().min(1, "Email is required").email("Enter a valid email").max(254);
export const passwordSchema = z.string().min(8, "Password must be at least 8 characters").max(128, "Password must be at most 128 characters");

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(30, "Phone must be at most 30 characters")
  .refine((value) => value === "" || value.length >= 5, "Phone must be at least 5 characters")
  .optional();

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(128),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100, "Name must be at most 100 characters"),
  email: emailSchema,
  phone: optionalPhoneSchema,
  password: passwordSchema,
  confirmPassword: z.string().min(1, "Please confirm your password"),
}).refine((v) => v.password === v.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });
export type RegisterValues = z.infer<typeof registerSchema>;

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Reset token is required").max(2048, "Reset token is invalid"),
  newPassword: passwordSchema,
  confirmPassword: z.string().min(1, "Please confirm your password"),
}).refine((v) => v.newPassword === v.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

export const staffCreateSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(100),
  email: emailSchema,
  phone: optionalPhoneSchema,
  role: z.enum(["operator", "admin"]),
  branchId: z.string().trim().optional().or(z.literal("")),
  password: passwordSchema,
  mustChangePassword: z.boolean().default(true),
}).superRefine((v, ctx) => {
  if (v.role === "operator" && !v.branchId) ctx.addIssue({ code: "custom", path: ["branchId"], message: "Branch is required for operators" });
  if (v.role === "admin" && v.branchId) ctx.addIssue({ code: "custom", path: ["branchId"], message: "Admin cannot be assigned to a branch" });
});
export type StaffCreateValues = z.infer<typeof staffCreateSchema>;

export const branchSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  code: z.string().trim().min(2, "Code is required").max(32).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, "Use letters, numbers, hyphens, underscores"),
  address: z.string().trim().min(3, "Address is required").max(500),
  district: z.string().trim().max(80).optional().or(z.literal("")),
  area: z.string().trim().max(80).optional().or(z.literal("")),
  phone: optionalPhoneSchema,
  isActive: z.boolean().default(true),
});
export type BranchFormValues = z.infer<typeof branchSchema>;
