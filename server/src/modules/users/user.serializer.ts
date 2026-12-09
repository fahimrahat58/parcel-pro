import type { SafeUserRecord } from "./user.service";
import type { UserRole, UserStatus } from "./user.constant";

export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: UserStatus;
  branchId?: string;
  authProviders: string[];
  isEmailVerified: boolean;
  mustChangePassword: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const toAdminUserDto = (user: SafeUserRecord): AdminUserDto => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  ...(user.phone ? { phone: user.phone } : {}),
  role: user.role,
  status: user.status,
  ...(user.branchId ? { branchId: String(user.branchId) } : {}),
  authProviders: [...user.authProviders],
  isEmailVerified: user.isEmailVerified,
  mustChangePassword: user.mustChangePassword,
  ...(user.lastLoginAt ? { lastLoginAt: user.lastLoginAt } : {}),
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});
