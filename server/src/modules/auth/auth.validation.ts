import { z } from "zod";
import { AUTH_CONSTANTS } from "../../constants/auth";

const normalizedEmailSchema = z
  .string()
  .trim()
  .min(1, "Email is required")
  .max(254, "Email must be at most 254 characters")
  .toLowerCase()
  .pipe(z.email("Invalid email address"));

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

export const registerSchema = z.strictObject({
  name: z.string().trim().min(2).max(100),
  email: normalizedEmailSchema,
  phone: z
    .string()
    .trim()
    .min(5)
    .max(30)
    .regex(/^[0-9+\-\s()]+$/, "Phone contains invalid characters")
    .optional(),
  password: passwordSchema,
});

export const loginSchema = z.strictObject({
  email: normalizedEmailSchema,
  password: z.string().min(1).max(AUTH_CONSTANTS.maxPasswordLength),
});

export const staffLoginSchema = z.strictObject({
  email: normalizedEmailSchema,
  password: z.string().min(1).max(AUTH_CONSTANTS.maxPasswordLength),
});

// Google ID token is opaque to the client beyond being a string; verification happens server-side.
export const googleLoginSchema = z.strictObject({
  idToken: z.string().trim().min(20).max(4096),
});

// No newPassword complexity confirmation field is required server-side; frontend may add confirm UX.
export const forgotPasswordSchema = z.strictObject({
  email: normalizedEmailSchema,
});

// Token is opaque; only basic shape/length is validated here. Password uses the same policy as registration.
export const resetPasswordSchema = z.strictObject({
  token: z.string().trim().min(20).max(2048),
  newPassword: passwordSchema,
});

const nameSchema = z.string().trim().min(2, "Name must be at least 2 characters").max(100, "Name must be at most 100 characters");
const phoneSchema = z.string().trim().min(5, "Phone must be at least 5 characters").max(30, "Phone must be at most 30 characters").regex(/^[0-9+\-\s()]+$/, "Phone contains invalid characters");
const profileImageUrlSchema = z
  .string()
  .trim()
  .max(300000, "Profile image is too large")
  .refine((v) => /^https:\/\/.+/i.test(v) || /^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/.test(v), {
    message: "Profile image must be an https URL or a PNG/JPG/WEBP data image",
  });

export const updateOwnProfileSchema = z
  .strictObject({
    name: nameSchema.optional(),
    phone: phoneSchema.optional().nullable(),
    profileImageUrl: profileImageUrlSchema.optional().nullable(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type StaffLoginInput = z.infer<typeof staffLoginSchema>;
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type UpdateOwnProfileInput = z.infer<typeof updateOwnProfileSchema>;
