import { Router } from "express";
import { authRouter } from "../modules/auth/auth.route";
import { branchRouter } from "../modules/branches/branch.route";
import { healthRouter } from "../modules/health/health.route";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/branches", branchRouter);
