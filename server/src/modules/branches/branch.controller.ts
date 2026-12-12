import type { Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http-status";
import { AppError } from "../../errors/AppError";
import { sendSuccess } from "../../utils/send-response";
import { branchService, type BranchActorContext, type SafeBranchRecord } from "./branch.service";
import type {
  CreateBranchInput,
  ListBranchesQuery,
  ListPublicBranchesQuery,
  UpdateBranchInput,
  UpdateBranchStatusInput,
} from "./branch.validation";

const toBranchDto = (branch: SafeBranchRecord) => ({
  id: String(branch._id),
  name: branch.name,
  code: branch.code,
  address: branch.address,
  ...(branch.district !== undefined ? { district: branch.district } : {}),
  ...(branch.area !== undefined ? { area: branch.area } : {}),
  ...(branch.phone !== undefined ? { phone: branch.phone } : {}),
  isActive: branch.isActive,
  createdAt: branch.createdAt,
  updatedAt: branch.updatedAt,
});

// Public-safe branch DTO: no internal staff/contact/admin metadata beyond service location.
const toPublicBranchDto = (branch: SafeBranchRecord) => ({
  id: String(branch._id),
  name: branch.name,
  code: branch.code,
  ...(branch.district !== undefined ? { district: branch.district } : {}),
  ...(branch.area !== undefined ? { area: branch.area } : {}),
  ...(branch.address ? { address: branch.address } : {}),
});

const getActorContext = (req: Request): BranchActorContext => ({
  ...(req.auth?.userId ? { actorUserId: req.auth.userId } : {}),
  ...(req.auth?.role ? { actorRole: req.auth.role } : {}),
  ...(req.ip ? { ip: req.ip } : {}),
  ...(req.get("user-agent") ? { userAgent: req.get("user-agent") as string } : {}),
});

export const createBranch = async (req: Request, res: Response): Promise<void> => {
  const branch = await branchService.create(req.body as CreateBranchInput, getActorContext(req));
  sendSuccess(res, { branch: toBranchDto(branch) }, "Branch created", HTTP_STATUS.CREATED);
};

export const listBranches = async (req: Request, res: Response): Promise<void> => {
  const query = req.query as unknown as ListBranchesQuery;
  const result = await branchService.list(
    {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.district ? { district: query.district } : {}),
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
      items: result.items.map(toBranchDto),
      meta: result.meta,
    },
    "Branches retrieved",
    HTTP_STATUS.OK,
  );
};

export const listPublicBranches = async (req: Request, res: Response): Promise<void> => {
  const query = req.query as unknown as ListPublicBranchesQuery;
  const result = await branchService.list(
    {
      isActive: true,
      ...(query.district ? { district: query.district } : {}),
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
    { items: result.items.map(toPublicBranchDto), meta: result.meta },
    "Public branches retrieved",
    HTTP_STATUS.OK,
  );
};

export const getBranchById = async (req: Request, res: Response): Promise<void> => {
  const id = (req.params as { id: string }).id;
  const branch = await branchService.findById(id);
  if (!branch) {
    throw new AppError("Branch not found", HTTP_STATUS.NOT_FOUND, { code: "BRANCH_NOT_FOUND" });
  }
  sendSuccess(res, { branch: toBranchDto(branch) }, "Branch retrieved", HTTP_STATUS.OK);
};

export const updateBranch = async (req: Request, res: Response): Promise<void> => {
  const id = (req.params as { id: string }).id;
  const branch = await branchService.update(id, req.body as UpdateBranchInput, getActorContext(req));
  sendSuccess(res, { branch: toBranchDto(branch) }, "Branch updated", HTTP_STATUS.OK);
};

export const updateBranchStatus = async (req: Request, res: Response): Promise<void> => {
  const id = (req.params as { id: string }).id;
  const body = req.body as UpdateBranchStatusInput;
  const branch = await branchService.setStatus(id, body.isActive, getActorContext(req));
  sendSuccess(res, { branch: toBranchDto(branch) }, "Branch status updated", HTTP_STATUS.OK);
};
