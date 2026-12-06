import type { NextFunction, Request, RequestHandler, Response } from "express";
import { env } from "../config";
import { HTTP_STATUS } from "../constants/http-status";
import { AppError } from "../errors/AppError";
import { safeTokenEquals } from "../utils/crypto";

export interface CsrfProtectionOptions {
  /**
   * When true, requests without a refresh cookie are allowed through so that
   * logout/refresh remain deterministic. Any request that *does* carry a
   * refresh cookie must still present a matching double-submit CSRF token.
   */
  allowMissingRefreshCookie?: boolean;
}

const getCookie = (req: Request, name: string): string | undefined => {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
};

export const createCsrfProtection = (options: CsrfProtectionOptions = {}): RequestHandler => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const refreshToken = getCookie(req, env.REFRESH_TOKEN_COOKIE_NAME);

    if (!refreshToken && options.allowMissingRefreshCookie) {
      next();
      return;
    }

    const cookieToken = getCookie(req, env.CSRF_COOKIE_NAME);
    const headerToken = req.get("x-csrf-token");

    if (!cookieToken || !headerToken || !safeTokenEquals(cookieToken, headerToken)) {
      next(
        new AppError("CSRF validation failed", HTTP_STATUS.FORBIDDEN, {
          code: "CSRF_INVALID",
        }),
      );
      return;
    }

    next();
  };
};
