import { z } from "zod";
import { AUTH_CONSTANTS } from "../../constants/auth";

const normalizedEmailSchema = z
  .string()
  .trim()
  .min(1, "Email is required")
  .max(254, "Email must be at most 254 characters")
  .toLowerCase()
  .pipe(z.email("Invalid email address"));

export const registerSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must be at most 100 characters"),
  email: normalizedEmailSchema,
  password: z
    .string()
    .min(AUTH_CONSTANTS.minPasswordLength, `Password must be at least ${AUTH_CONSTANTS.minPasswordLength} characters`)
    .max(AUTH_CONSTANTS.maxPasswordLength, `Password must be at most ${AUTH_CONSTANTS.maxPasswordLength} characters`),
  phone: z.string().trim().min(5, "Phone must be at least 5 characters").max(30).optional(),
});

export const forgotPasswordSchema = z.strictObject({
  email: normalizedEmailSchema,
});

export const resetPasswordSchema = z.strictObject({
  token: z.string().trim().min(1, "Reset token is required").max(2048, "Reset token is invalid"),
  newPassword: z
    .string()
    .min(AUTH_CONSTANTS.minPasswordLength, `Password must be at least ${AUTH_CONSTANTS.minPasswordLength} characters`)
    .max(AUTH_CONSTANTS.maxPasswordLength, `Password must be at most ${AUTH_CONSTANTS.maxPasswordLength} characters`),
});

export const loginSchema = z.strictObject({
  email: normalizedEmailSchema,
  password: z.string().min(1, "Password is required").max(AUTH_CONSTANTS.maxPasswordLength),
});

export const staffLoginSchema = z.object({
  email: normalizedEmailSchema,
  password: z.string().min(1, "Password is required").max(AUTH_CONSTANTS.maxPasswordLength),
});

export const googleLoginSchema = z.strictObject({
  idToken: z.string().trim().min(1, "idToken is required").max(8192, "idToken is too large"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type StaffLoginInput = z.infer<typeof staffLoginSchema>;
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
