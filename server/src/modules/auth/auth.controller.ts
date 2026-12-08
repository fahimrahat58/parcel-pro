import type { Request, Response } from "express";
import { env } from "../../config";
import { HTTP_STATUS } from "../../constants/http-status";
import { AppError } from "../../errors/AppError";
import { clearAuthCookies, setAuthCookies } from "../../utils/cookies";
import { sendSuccess } from "../../utils/send-response";
import {
  PASSWORD_RESET_REQUEST_GENERIC_MESSAGE,
  PASSWORD_RESET_SUCCESS_MESSAGE,
  REGISTER_GENERIC_MESSAGE,
} from "./auth.constant";
import { authService, type AuthRequestContext, type AuthTokensResult } from "./auth.service";
import type {
  ForgotPasswordInput,
  GoogleLoginInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  StaffLoginInput,
} from "./auth.validation";

const buildContext = (req: Request): AuthRequestContext => {
  const context: AuthRequestContext = {};
  if (req.ip) context.ip = req.ip;
  const userAgent = req.get("user-agent");
  if (userAgent) context.userAgent = userAgent;
  return context;
};

const getRefreshToken = (req: Request): string | undefined => {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[env.REFRESH_TOKEN_COOKIE_NAME];
  return typeof value === "string" && value.length > 0 ? value : undefined;
};

const sendAuthResult = (res: Response, result: AuthTokensResult): void => {
  setAuthCookies(res, {
    refreshToken: result.refreshToken,
    csrfToken: result.csrfToken,
  });

  sendSuccess(
    res,
    {
      accessToken: result.accessToken,
      tokenType: "Bearer",
      expiresInSeconds: result.expiresInSeconds,
      user: result.user,
    },
    "Authentication successful",
    HTTP_STATUS.OK,
  );
};

export const register = async (req: Request, res: Response): Promise<void> => {
  await authService.register(req.body as RegisterInput, buildContext(req));

  // Identical response for new and duplicate emails (anti-enumeration).
  sendSuccess(res, null, REGISTER_GENERIC_MESSAGE, HTTP_STATUS.CREATED);
};

export const forgotPassword = async (req: Request, res: Response): Promise<void> => {
  await authService.forgotPassword(req.body as ForgotPasswordInput, buildContext(req));
  sendSuccess(res, null, PASSWORD_RESET_REQUEST_GENERIC_MESSAGE, HTTP_STATUS.OK);
};

export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  await authService.resetPassword(req.body as ResetPasswordInput, buildContext(req));
  sendSuccess(res, null, PASSWORD_RESET_SUCCESS_MESSAGE, HTTP_STATUS.OK);
};

export const login = async (req: Request, res: Response): Promise<void> => {
  const result = await authService.login(req.body as LoginInput, buildContext(req));
  sendAuthResult(res, result);
};

export const staffLogin = async (req: Request, res: Response): Promise<void> => {
  const result = await authService.staffLogin(req.body as StaffLoginInput, buildContext(req));
  sendAuthResult(res, result);
};

export const googleLogin = async (req: Request, res: Response): Promise<void> => {
  const result = await authService.googleLogin(req.body as GoogleLoginInput, buildContext(req));
  sendAuthResult(res, result);
};

export const refresh = async (req: Request, res: Response): Promise<void> => {
  const refreshToken = getRefreshToken(req);
  const csrfToken = req.get("x-csrf-token");

  if (!refreshToken) {
    throw new AppError("Refresh session is required", HTTP_STATUS.UNAUTHORIZED, {
      code: "SESSION_INVALID",
    });
  }
  if (!csrfToken) {
    throw new AppError("CSRF validation failed", HTTP_STATUS.FORBIDDEN, { code: "CSRF_INVALID" });
  }

  const result = await authService.refresh(refreshToken, csrfToken, buildContext(req));
  sendAuthResult(res, result);
};

export const logout = async (req: Request, res: Response): Promise<void> => {
  await authService.logout(getRefreshToken(req), req.get("x-csrf-token"), buildContext(req));
  clearAuthCookies(res);

  sendSuccess(res, null, "Logged out successfully", HTTP_STATUS.OK);
};

export const logoutAll = async (req: Request, res: Response): Promise<void> => {
  if (!req.auth) {
    throw new AppError("Authentication required", HTTP_STATUS.UNAUTHORIZED, { code: "AUTH_REQUIRED" });
  }

  await authService.logoutAll(req.auth.userId, buildContext(req));
  clearAuthCookies(res);

  sendSuccess(res, null, "Logged out of all sessions", HTTP_STATUS.OK);
};

export const me = async (req: Request, res: Response): Promise<void> => {
  if (!req.auth) {
    throw new AppError("Authentication required", HTTP_STATUS.UNAUTHORIZED, { code: "AUTH_REQUIRED" });
  }

  const profile = await authService.me(req.auth.user);
  sendSuccess(res, { user: profile }, "Current user", HTTP_STATUS.OK);
};
