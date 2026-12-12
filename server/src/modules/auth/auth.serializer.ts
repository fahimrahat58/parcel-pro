import type { SafeUserRecord } from "../users/user.service";
import type { UserRole } from "../../constants/auth";

/**
 * Safe authenticated-user profile. Deliberately excludes passwordHash, Google
 * identity internals, tokenVersion, failedLoginCount/lockout fields, and other
 * internal security metadata. branchId is exposed only as an identifier (never trusted from client input).
 */
export interface AuthUserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: "active";
  branchId?: string;
  authProviders: string[];
  isEmailVerified: boolean;
  mustChangePassword: boolean;
  lastLoginAt?: Date;
  profileImageUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Customer-facing profile only. Kept for backward-compatible customer typing.
 */
export interface CustomerProfile extends Omit<AuthUserProfile, "role" | "branchId"> {
  role: "customer";
}

export const toAuthUserProfile = (user: SafeUserRecord): AuthUserProfile => {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    ...(user.phone ? { phone: user.phone } : {}),
    role: user.role,
    status: "active",
    ...(user.branchId ? { branchId: String(user.branchId) } : {}),
    authProviders: [...user.authProviders],
    isEmailVerified: user.isEmailVerified,
    mustChangePassword: user.mustChangePassword,
    ...(user.lastLoginAt ? { lastLoginAt: user.lastLoginAt } : {}),
    ...((user as SafeUserRecord & { profileImageUrl?: string }).profileImageUrl
      ? { profileImageUrl: (user as SafeUserRecord & { profileImageUrl?: string }).profileImageUrl }
      : {}),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};

export const toCustomerProfile = (user: SafeUserRecord): CustomerProfile => {
  if (user.role !== "customer") {
    // Callers must never serialize privileged accounts through the customer API.
    throw new Error("Refusing to serialize a non-customer profile");
  }
  const profile = toAuthUserProfile(user);
  return profile as CustomerProfile;
};
