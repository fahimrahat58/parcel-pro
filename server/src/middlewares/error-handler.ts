import type { NextFunction, Request, Response } from "express";
import { env } from "../config";
import { HTTP_STATUS } from "../constants/http-status";
import { AppError } from "../errors/AppError";

type ErrorResponse = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  stack?: string;
};

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  const isAppError = err instanceof AppError;
  const statusCode = isAppError ? err.statusCode : HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const message = isAppError ? err.message : "Internal server error";
  const code = isAppError ? err.code : "INTERNAL_SERVER_ERROR";

  if (!isAppError || !err.isOperational) {
    console.error("[error]", err);
  }

  const response: ErrorResponse = {
    success: false,
    error: {
      code,
      message,
    },
  };

  if (isAppError && err.details !== undefined) {
    response.error.details = err.details;
  }

  // Never expose internal stack traces or filesystem paths in HTTP responses.
  // Server-side diagnostics are emitted via console.error above / application logging.
  void env;

  res.status(statusCode).json(response);
};
