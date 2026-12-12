import { Router } from "express";
import { authRouter } from "../modules/auth/auth.route";
import { branchRouter, publicBranchRouter } from "../modules/branches/branch.route";
import { healthRouter, readyRouter } from "../modules/health/health.route";
import { adminUserRouter, profileRouter } from "../modules/users/user.route";
import { parcelPublicRouter, parcelRouter, parcelTrackingRouter } from "../modules/parcels/parcel.route";
import { paymentCallbackRouter, paymentRouter } from "../modules/payments/payment.route";
import { reportRouter } from "../modules/reports/report.route";
import { auditLogRouter } from "../modules/audit/audit-log.route";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/ready", readyRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/users", profileRouter); // authenticated self-profile
apiRouter.use("/public/branches", publicBranchRouter); // public, active-only, safe fields
apiRouter.use("/public/parcels", parcelPublicRouter); // public quote (server-side pricing)
apiRouter.use("/branches", branchRouter);
apiRouter.use("/admin/users", adminUserRouter);
apiRouter.use("/parcels/track", parcelTrackingRouter);
apiRouter.use("/payments", paymentCallbackRouter); // public SSLCommerz callbacks/IPN (no auth)
apiRouter.use("/parcels", parcelRouter);
apiRouter.use("/payments", paymentRouter); // authenticated payment APIs
apiRouter.use("/reports", reportRouter);
apiRouter.use("/audit-logs", auditLogRouter);
