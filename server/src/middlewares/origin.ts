import type { NextFunction, Request, Response } from "express";
import { env } from "../config";
import { HTTP_STATUS } from "../constants/http-status";
import { AppError } from "../errors/AppError";

const allowedOrigins = env.CORS_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const isTrustedOrigin = (origin: string | undefined): boolean =>
  Boolean(origin && allowedOrigins.includes(origin));

/**
 * Cookie-authenticated state-changing auth endpoints must only accept requests
 * initiated from an explicitly allow-listed frontend origin.
 */
export const requireTrustedOrigin = (req: Request, _res: Response, next: NextFunction): void => {
  const origin = req.get("origin");

  if (!isTrustedOrigin(origin)) {
    next(
      new AppError("Request origin is not allowed", HTTP_STATUS.FORBIDDEN, {
        code: "INVALID_ORIGIN",
      }),
    );
    return;
  }

  next();
};
