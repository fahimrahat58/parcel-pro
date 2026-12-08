import { Router } from "express";
import { requireAuth } from "../../middlewares/auth";
import { createCsrfProtection } from "../../middlewares/csrf";
import { requireTrustedOrigin } from "../../middlewares/origin";
import { authRateLimiter } from "../../middlewares/rate-limit";
import { validateRequest } from "../../middlewares/validate-request";
import { asyncHandler } from "../../utils/asyncHandler";
import {
  forgotPassword,
  googleLogin,
  login,
  logout,
  logoutAll,
  me,
  refresh,
  register,
  resetPassword,
  staffLogin,
} from "./auth.controller";
import {
  forgotPasswordSchema,
  googleLoginSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  staffLoginSchema,
} from "./auth.validation";

export const authRouter = Router();

const csrfProtection = createCsrfProtection({ allowMissingRefreshCookie: true });

authRouter.post(
  "/register",
  authRateLimiter,
  validateRequest({ body: registerSchema }),
  asyncHandler(register),
);

authRouter.post(
  "/login",
  authRateLimiter,
  validateRequest({ body: loginSchema }),
  asyncHandler(login),
);

authRouter.post(
  "/forgot-password",
  authRateLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  asyncHandler(forgotPassword),
);

authRouter.post(
  "/reset-password",
  authRateLimiter,
  validateRequest({ body: resetPasswordSchema }),
  asyncHandler(resetPassword),
);

authRouter.post(
  "/staff/login",
  authRateLimiter,
  validateRequest({ body: staffLoginSchema }),
  asyncHandler(staffLogin),
);

authRouter.post(
  "/google",
  authRateLimiter,
  validateRequest({ body: googleLoginSchema }),
  asyncHandler(googleLogin),
);

authRouter.post(
  "/refresh",
  authRateLimiter,
  requireTrustedOrigin,
  csrfProtection,
  asyncHandler(refresh),
);

authRouter.post(
  "/logout",
  requireTrustedOrigin,
  csrfProtection,
  asyncHandler(logout),
);

authRouter.post(
  "/logout-all",
  requireAuth,

  asyncHandler(logoutAll),
);

authRouter.get(
  "/me",
  requireAuth,

  asyncHandler(me),
);
