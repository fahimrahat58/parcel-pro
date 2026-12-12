import { Router } from "express";
import { requireAdmin, requireAuth } from "../../middlewares/auth";
import { publicRateLimiter } from "../../middlewares/rate-limit";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../utils/asyncHandler";
import {
  createBranch,
  getBranchById,
  listBranches,
  listPublicBranches,
  updateBranch,
  updateBranchStatus,
} from "./branch.controller";
import {
  branchIdParamsSchema,
  createBranchSchema,
  listBranchesQuerySchema,
  listPublicBranchesQuerySchema,
  updateBranchSchema,
  updateBranchStatusSchema,
} from "./branch.validation";

export const publicBranchRouter = Router();

// Public, read-only, active-branch directory (safe fields only). Dedicated limiter discourages scraping.
publicBranchRouter.get(
  "/",
  publicRateLimiter,
  validateRequest({ query: listPublicBranchesQuerySchema }),
  asyncHandler(listPublicBranches),
);

export const branchRouter = Router();

// P3-H.1: Branch management is admin-only. (No public/operator self-branch exposure in this stage.)
branchRouter.use(requireAuth, requireAdmin);

branchRouter.post(
  "/",
  validateRequest({ body: createBranchSchema }),
  asyncHandler(createBranch),
);

branchRouter.get(
  "/",
  validateRequest({ query: listBranchesQuerySchema }),
  asyncHandler(listBranches),
);

branchRouter.get(
  "/:id",
  validateRequest({ params: branchIdParamsSchema }),
  asyncHandler(getBranchById),
);

branchRouter.patch(
  "/:id",
  validateRequest({ params: branchIdParamsSchema, body: updateBranchSchema }),
  asyncHandler(updateBranch),
);

branchRouter.patch(
  "/:id/status",
  validateRequest({ params: branchIdParamsSchema, body: updateBranchStatusSchema }),
  asyncHandler(updateBranchStatus),
);
