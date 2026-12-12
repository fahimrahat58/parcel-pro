import type { HydratedDocument, Model, Types } from "mongoose";
import type { AuthProvider, UserRole, UserStatus } from "./user.constant";

export interface IUserGoogleIdentity {
  googleId: string;
  email?: string;
  emailVerified: boolean;
  linkedAt: Date;
}

export interface IUser {
  name: string;
  email: string;
  phone?: string;
  passwordHash?: string;
  role: UserRole;
  status: UserStatus;
  branchId?: Types.ObjectId;
  google?: IUserGoogleIdentity;
  authProviders: AuthProvider[];
  isEmailVerified: boolean;
  tokenVersion: number;
  lastLoginAt?: Date;
  passwordChangedAt?: Date;
  failedLoginCount: number;
  lockUntil?: Date;
  mustChangePassword: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  suspendedAt?: Date;
  deactivatedAt?: Date;
  profileImageUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;
export type UserModel = Model<IUser>;
