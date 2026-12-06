export const AUTH_CONSTANTS = {
  accessTokenType: "Bearer",
  refreshTokenBytes: 48,
  csrfTokenBytes: 32,
  passwordResetTokenBytes: 48,
  staffInviteTokenBytes: 48,
  minPasswordLength: 8,
  maxPasswordLength: 128,
} as const;

/**
 * Account lockout policy for local credential login.
 * Kept in code (not request-controlled) so clients cannot weaken it.
 */
export const AUTH_LOCKOUT = {
  maxFailedAttempts: 5,
  lockDurationMs: 15 * 60 * 1000,
} as const;

export const USER_ROLES = ["customer", "operator", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["active", "suspended", "deactivated"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const AUTH_PROVIDERS = ["local", "google"] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];
