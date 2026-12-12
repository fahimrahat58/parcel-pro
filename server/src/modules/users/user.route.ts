import { Router } from "express";
import { requireAdmin, requireAuth } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../utils/asyncHandler";
import {
  assignOperatorBranch,
  createStaffUser,
  getUserById,
  listUsers,
  updateOwnProfile,
  updateUserStatus,
} from "./user.controller";
import {
  assignOperatorBranchSchema,
  createAdminManagedUserSchema,
  listUsersQuerySchema,
  updateOwnProfileSchema,
  updateUserStatusSchema,
  userIdParamsSchema,
} from "./user.validation";

export const adminUserRouter = Router();

// P3-H.3.2/H.3.3: Admin-only user management API. No public/operator/self-service access.
adminUserRouter.use(requireAuth, requireAdmin);

adminUserRouter.post(
  "/staff",
  validateRequest({ body: createAdminManagedUserSchema }),
  asyncHandler(createStaffUser),
);

adminUserRouter.get(
  "/",
  validateRequest({ query: listUsersQuerySchema }),
  asyncHandler(listUsers),
);

adminUserRouter.get(
  "/:id",
  validateRequest({ params: userIdParamsSchema }),
  asyncHandler(getUserById),
);

adminUserRouter.patch(
  "/:id/status",
  validateRequest({ params: userIdParamsSchema, body: updateUserStatusSchema }),
  asyncHandler(updateUserStatus),
);

adminUserRouter.patch(
  "/:id/branch",
  validateRequest({ params: userIdParamsSchema, body: assignOperatorBranchSchema }),
  asyncHandler(assignOperatorBranch),
);

// Customer self-profile endpoint (mounted separately).
export const profileRouter = Router();
profileRouter.patch(
  "/me/profile",
  requireAuth,
  validateRequest({ body: updateOwnProfileSchema }),
  asyncHandler(updateOwnProfile),
);
