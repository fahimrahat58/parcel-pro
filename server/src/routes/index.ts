import { Router } from "express";
import { authRouter } from "../modules/auth/auth.route";
import { branchRouter } from "../modules/branches/branch.route";
import { healthRouter } from "../modules/health/health.route";
import { adminUserRouter } from "../modules/users/user.route";
import { parcelRouter, parcelTrackingRouter } from "../modules/parcels/parcel.route";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/branches", branchRouter);
apiRouter.use("/admin/users", adminUserRouter);
apiRouter.use("/parcels/track", parcelTrackingRouter);
apiRouter.use("/parcels", parcelRouter);
