import type { SafeUserRecord } from "../users/user.service";

/**
 * Customer-facing profile only. Deliberately excludes passwordHash, Google
 * identity data, tokenVersion, branchId and other internal security metadata.
 */
export interface CustomerProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: "customer";
  status: "active";
  authProviders: string[];
  isEmailVerified: boolean;
  mustChangePassword: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const toCustomerProfile = (user: SafeUserRecord): CustomerProfile => {
  if (user.role !== "customer") {
    // Callers must never serialize privileged accounts through the customer API.
    throw new Error("Refusing to serialize a non-customer profile");
  }

  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    ...(user.phone ? { phone: user.phone } : {}),
    role: "customer",
    status: "active",
    authProviders: [...user.authProviders],
    isEmailVerified: user.isEmailVerified,
    mustChangePassword: user.mustChangePassword,
    ...(user.lastLoginAt ? { lastLoginAt: user.lastLoginAt } : {}),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};
