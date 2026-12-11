import "dotenv/config";
import { z } from "zod";

const emptyToUndefined = (value: unknown) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) return true;
    if (["false", "0", "no", "off"].includes(normalized)) return false;
  }
  return value;
}, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGO_URI: z.string().trim().min(1, "MONGO_URI is required"),
  CORS_ORIGIN: z.string().trim().min(1, "CORS_ORIGIN is required"),
  APP_NAME: z.preprocess(emptyToUndefined, z.string().trim().min(1).default("ParcelPro API")),

  // Auth / session
  JWT_ACCESS_SECRET: z.string().trim().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_ACCESS_EXPIRES_IN: z.preprocess(emptyToUndefined, z.string().trim().min(1).default("15m")),
  REFRESH_TOKEN_EXPIRES_DAYS: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(7)),
  REFRESH_TOKEN_COOKIE_NAME: z.preprocess(emptyToUndefined, z.string().trim().min(1).default("pp_refresh")),
  CSRF_COOKIE_NAME: z.preprocess(emptyToUndefined, z.string().trim().min(1).default("pp_csrf")),
  COOKIE_SECURE: booleanFromEnv.default(false),
  COOKIE_SAME_SITE: z.preprocess(emptyToUndefined, z.enum(["strict", "lax", "none"]).default("strict")),
  COOKIE_DOMAIN: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  TRUST_PROXY: booleanFromEnv.default(false),

  // Password reset
  PASSWORD_RESET_TOKEN_EXPIRES_MINUTES: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().positive().default(30),
  ),
  PASSWORD_RESET_URL_BASE: z.string().trim().url("PASSWORD_RESET_URL_BASE must be a valid URL"),

  // Google OAuth
  // Google ID token audience for P3-F customer Google sign-in. No secret is required for ID token verification.
  GOOGLE_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  GOOGLE_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  GOOGLE_OAUTH_REDIRECT_URI: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),

  // Bootstrap/admin provisioning (one-time seed command)
  ADMIN_BOOTSTRAP_EMAIL: z.preprocess(emptyToUndefined, z.string().trim().email().optional()),
  ADMIN_BOOTSTRAP_PASSWORD: z.preprocess(emptyToUndefined, z.string().min(8).optional()),

  // SMTP (mailer abstraction; optional until configured)
  SMTP_HOST: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  SMTP_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
  SMTP_SECURE: booleanFromEnv.default(false),
  SMTP_USER: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  SMTP_PASS: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  SMTP_FROM: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(900000)),
  RATE_LIMIT_MAX: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(100)),
  AUTH_RATE_LIMIT_WINDOW_MS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().positive().default(900000),
  ),
  AUTH_RATE_LIMIT_MAX: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(10)),
  TRACKING_RATE_LIMIT_WINDOW_MS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().positive().default(60000),
  ),
  TRACKING_RATE_LIMIT_MAX: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(20)),

  // SSLCommerz (Phase 05)
  SSLCOMMERZ_STORE_ID: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  SSLCOMMERZ_STORE_PASSWORD: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  SSLCOMMERZ_IS_SANDBOX: booleanFromEnv.default(true),
  SSLCOMMERZ_INIT_URL: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  SSLCOMMERZ_VALIDATION_URL: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  SSLCOMMERZ_SUCCESS_URL: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  SSLCOMMERZ_FAIL_URL: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  SSLCOMMERZ_CANCEL_URL: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  SSLCOMMERZ_IPN_URL: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
  SSLCOMMERZ_REQUEST_TIMEOUT_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(10000)),
  PAYMENT_RATE_LIMIT_WINDOW_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(900000)),
  PAYMENT_RATE_LIMIT_MAX: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(20)),
  PAYMENT_CALLBACK_RATE_LIMIT_WINDOW_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(60000)),
  PAYMENT_CALLBACK_RATE_LIMIT_MAX: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().default(120)),
  FRONTEND_PAYMENT_RESULT_URL_BASE: z.preprocess(emptyToUndefined, z.string().trim().url().optional()),
});

const parsed = envSchema
  .superRefine((value, ctx) => {
    const smtpConnectionFields = [value.SMTP_HOST, value.SMTP_PORT, value.SMTP_FROM] as const;
    const smtpConnectionConfiguredCount = smtpConnectionFields.filter((v) => v !== undefined).length;
    if (smtpConnectionConfiguredCount > 0 && smtpConnectionConfiguredCount < smtpConnectionFields.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SMTP_HOST"],
        message: "SMTP_HOST, SMTP_PORT, and SMTP_FROM must be configured together",
      });
    }

    const hasUser = value.SMTP_USER !== undefined;
    const hasPass = value.SMTP_PASS !== undefined;
    if (hasUser !== hasPass) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SMTP_USER"],
        message: "SMTP_USER and SMTP_PASS must be configured together",
      });
    }

    const sslFields = [value.SSLCOMMERZ_STORE_ID, value.SSLCOMMERZ_STORE_PASSWORD, value.SSLCOMMERZ_SUCCESS_URL, value.SSLCOMMERZ_FAIL_URL, value.SSLCOMMERZ_CANCEL_URL, value.SSLCOMMERZ_IPN_URL];
    const configured = sslFields.filter((v) => v !== undefined).length;
    if (configured > 0 && configured < sslFields.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["SSLCOMMERZ_STORE_ID"], message: "SSLCOMMERZ_STORE_ID, SSLCOMMERZ_STORE_PASSWORD, SSLCOMMERZ_SUCCESS_URL, SSLCOMMERZ_FAIL_URL, SSLCOMMERZ_CANCEL_URL, and SSLCOMMERZ_IPN_URL must be configured together" });
    }
    if (value.NODE_ENV === "production" && configured < sslFields.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["SSLCOMMERZ_STORE_ID"], message: "SSLCommerz configuration is required in production" });
    }
  })
  .safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration: ${issues}`);
}

export const env = parsed.data;
export type Env = typeof env;

export const isPasswordResetMailerConfigured = (value: Env = env): boolean =>
  Boolean(value.SMTP_HOST && value.SMTP_PORT && value.SMTP_FROM);

export const isSslCommerzConfigured = (value: Env = env): boolean =>
  Boolean(
    value.SSLCOMMERZ_STORE_ID &&
      value.SSLCOMMERZ_STORE_PASSWORD &&
      value.SSLCOMMERZ_SUCCESS_URL &&
      value.SSLCOMMERZ_FAIL_URL &&
      value.SSLCOMMERZ_CANCEL_URL &&
      value.SSLCOMMERZ_IPN_URL,
  );

export const getSslCommerzInitUrl = (value: Env = env): string =>
  value.SSLCOMMERZ_INIT_URL ??
  (value.SSLCOMMERZ_IS_SANDBOX
    ? 'https://sandbox.sslcommerz.com/gwprocess/v4/api.php'
    : 'https://securepay.sslcommerz.com/gwprocess/v4/api.php');

export const getSslCommerzValidationUrl = (value: Env = env): string =>
  value.SSLCOMMERZ_VALIDATION_URL ??
  (value.SSLCOMMERZ_IS_SANDBOX
    ? 'https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php'
    : 'https://securepay.sslcommerz.com/validator/api/validationserverAPI.php');
