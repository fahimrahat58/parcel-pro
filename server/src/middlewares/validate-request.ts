import type { NextFunction, Request, Response } from "express";
import { ZodError, type ZodTypeAny } from "zod";
import { AppError } from "../errors/AppError";
import { HTTP_STATUS } from "../constants/http-status";

type RequestSchemas = {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
};

const formatZodError = (error: ZodError) => {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
    code: issue.code,
  }));
};

export const validateRequest = (schemas: RequestSchemas) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) {
        req.body = schemas.body.parse(req.body) as unknown;
      }
      if (schemas.query) {
        const parsedQuery = schemas.query.parse(req.query) as Request["query"];
        // Express 5 exposes req.query as a getter; define the parsed value on the request instance.
        Object.defineProperty(req, "query", {
          value: parsedQuery,
          configurable: true,
          enumerable: true,
          writable: true,
        });
      }
      if (schemas.params) {
        const parsedParams = schemas.params.parse(req.params) as Request["params"];
        req.params = parsedParams;
      }
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        next(
          new AppError("Validation failed", HTTP_STATUS.BAD_REQUEST, {
            code: "VALIDATION_ERROR",
            details: formatZodError(error),
            isOperational: true,
          }),
        );
        return;
      }
      next(error);
    }
  };
};
