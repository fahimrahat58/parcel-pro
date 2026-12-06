export const USER_ROLES = ["customer", "operator", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["active", "suspended", "deactivated"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const AUTH_PROVIDERS = ["local", "google"] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

export const USER_PUBLIC_FIELDS = [
  "_id",
  "name",
  "email",
  "phone",
  "role",
  "status",
  "branchId",
  "authProviders",
  "isEmailVerified",
  "mustChangePassword",
  "lastLoginAt",
  "createdAt",
  "updatedAt",
] as const;
