import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError";
import { HTTP_STATUS } from "../constants/http-status";

export const notFoundHandler = (req: Request, _res: Response, next: NextFunction): void => {
  next(
    new AppError(`Route not found: ${req.method} ${req.originalUrl}`, HTTP_STATUS.NOT_FOUND, {
      code: "RESOURCE_NOT_FOUND",
      isOperational: true,
    }),
  );
};
