import { Router } from "express";
import { authRouter } from "../modules/auth/auth.route";
import { healthRouter } from "../modules/health/health.route";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
