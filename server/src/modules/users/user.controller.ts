import type { Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http-status";
import { AppError } from "../../errors/AppError";
import type { UserRole } from "./user.constant";
import { sendSuccess } from "../../utils/send-response";
import { toAdminUserDto } from "./user.serializer";
import { userService } from "./user.service";
import type {
  AssignOperatorBranchInput,
  CreateAdminManagedUserInput,
  ListUsersQuery,
  UpdateOwnProfileInput,
  UpdateUserStatusInput,
} from "./user.validation";
import { toAuthUserProfile } from "../auth/auth.serializer";

export const listUsers = async (req: Request, res: Response): Promise<void> => {
  const query = req.query as unknown as ListUsersQuery;
  const result = await userService.listAdminUsers(
    {
      ...(query.role ? { role: query.role } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.search ? { search: query.search } : {}),
    },
    {
      page: query.page,
      limit: query.limit,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    },
  );

  sendSuccess(
    res,
    {
      items: result.items.map(toAdminUserDto),
      meta: result.meta,
    },
    "Users retrieved",
    HTTP_STATUS.OK,
  );
};

export const getUserById = async (req: Request, res: Response): Promise<void> => {
  const id = (req.params as { id: string }).id;
  const user = await userService.getAdminUserById(id);
  sendSuccess(res, { user: toAdminUserDto(user) }, "User retrieved", HTTP_STATUS.OK);
};

const actorContext = (req: Request) => {
  if (!req.auth) {
    throw new Error("Authenticated actor context is required");
  }
  const ctx: {
    actorUserId: string;
    actorRole: UserRole;
    ip?: string;
    userAgent?: string;
  } = {
    actorUserId: req.auth.userId,
    actorRole: req.auth.role,
  };
  if (req.ip) ctx.ip = req.ip;
  const ua = req.get("user-agent");
  if (ua) ctx.userAgent = ua;
  return ctx;
};

export const createStaffUser = async (req: Request, res: Response): Promise<void> => {
  const body = req.body as CreateAdminManagedUserInput;
  const user = await userService.createAdminManagedUser({
    name: body.name,
    email: body.email,
    role: body.role,
    password: body.password,
    mustChangePassword: body.mustChangePassword ?? true,
    ...actorContext(req),
    ...(body.phone ? { phone: body.phone } : {}),
    ...(body.branchId ? { branchId: body.branchId } : {}),
  });

  sendSuccess(res, { user: toAdminUserDto(user) }, "Staff user created", HTTP_STATUS.CREATED);
};

export const updateUserStatus = async (req: Request, res: Response): Promise<void> => {
  const id = (req.params as { id: string }).id;
  const body = req.body as UpdateUserStatusInput;
  const user = await userService.updateAccountStatus(id, body.status, actorContext(req));
  sendSuccess(res, { user: toAdminUserDto(user) }, "User status updated", HTTP_STATUS.OK);
};

export const assignOperatorBranch = async (req: Request, res: Response): Promise<void> => {
  const id = (req.params as { id: string }).id;
  const body = req.body as AssignOperatorBranchInput;
  const user = await userService.assignOperatorBranch({
    userId: id,
    branchId: body.branchId,
    ...actorContext(req),
  });
  sendSuccess(res, { user: toAdminUserDto(user) }, "Operator branch updated", HTTP_STATUS.OK);
};

export const updateOwnProfile = async (req: Request, res: Response): Promise<void> => {
  if (!req.auth) {
    throw new AppError("Authentication required", HTTP_STATUS.UNAUTHORIZED, { code: "AUTH_REQUIRED" });
  }
  if (req.auth.role !== "customer") {
    throw new AppError("Only customers can update this profile", HTTP_STATUS.FORBIDDEN, { code: "FORBIDDEN" });
  }
  const body = req.body as UpdateOwnProfileInput;
  const user = await userService.updateOwnProfile(req.auth.userId, {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.phone !== undefined ? { phone: body.phone } : {}),
    ...(body.profileImageUrl !== undefined ? { profileImageUrl: body.profileImageUrl } : {}),
  });
  sendSuccess(res, { user: toAuthUserProfile(user) }, "Profile updated", HTTP_STATUS.OK);
};
