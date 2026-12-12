import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import express, { type Application, type NextFunction, type Request, type Response } from "express";
import swaggerUi from "swagger-ui-express";
import { env } from "./config";
import { AppError } from "./errors/AppError";
import { HTTP_STATUS } from "./constants/http-status";
import { errorHandler } from "./middlewares/error-handler";
import { notFoundHandler } from "./middlewares/not-found";
import { generalRateLimiter } from "./middlewares/rate-limit";
import { requestLogger } from "./middlewares/request-logger";
import { apiRouter } from "./routes";
import { openApiSpec } from "./config/swagger";

const REQUEST_BODY_LIMIT = "1mb";

const allowedOrigins = env.CORS_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const createApp = (): Application => {
  const app = express();

  app.disable("x-powered-by");
  if (env.TRUST_PROXY) {
    app.set("trust proxy", 1);
  }

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Non-browser/server-to-server requests may have no Origin header.
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: REQUEST_BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: REQUEST_BODY_LIMIT }));
  app.use((err: unknown, _req: Request, _res: Response, next: NextFunction) => {
    // Malformed JSON or oversized/invalid body parsing errors from express body parsers.
    if (err && typeof err === "object" && "type" in err) {
      const bodyParserError = err as { type?: string; status?: number; message?: string };
      if (bodyParserError.type === "entity.parse.failed") {
        next(
          new AppError("Invalid JSON request body", HTTP_STATUS.BAD_REQUEST, {
            code: "INVALID_JSON",
            isOperational: true,
          }),
        );
        return;
      }
      if (bodyParserError.type === "entity.too.large") {
        next(
          new AppError("Request body is too large", 413, {
            code: "PAYLOAD_TOO_LARGE",
            isOperational: true,
          }),
        );
        return;
      }
    }

    if (err instanceof SyntaxError && "body" in (err as object)) {
      next(
        new AppError("Invalid JSON request body", HTTP_STATUS.BAD_REQUEST, {
          code: "INVALID_JSON",
          isOperational: true,
        }),
      );
      return;
    }
    next(err);
  });
  app.use(requestLogger);

  app.get("/", (_req, res) => {
    res.status(200).json({
      success: true,
      message: "ParcelPro API is running",
      data: {
        service: env.APP_NAME,
        version: "v1",
      },
    });
  });

  app.use("/api/v1/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.get("/api/v1/docs.json", (_req, res) => {
    res.status(200).json(openApiSpec);
  });

  app.use("/api/v1", generalRateLimiter, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
