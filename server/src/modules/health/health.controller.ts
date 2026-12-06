import type { Request, Response } from "express";
import { env } from "../../config";
import { HTTP_STATUS } from "../../constants/http-status";
import { getDatabaseHealth } from "../../database/connect";
import { sendSuccess } from "../../utils/send-response";

export const getAppHealth = (_req: Request, res: Response): void => {
  sendSuccess(
    res,
    {
      status: "ok",
      service: env.APP_NAME,
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    },
    "Application is healthy",
    HTTP_STATUS.OK,
  );
};

export const getDbHealth = (_req: Request, res: Response): void => {
  const db = getDatabaseHealth();
  const isHealthy = db.connected;

  res.status(isHealthy ? HTTP_STATUS.OK : HTTP_STATUS.SERVICE_UNAVAILABLE).json({
    success: isHealthy,
    message: isHealthy ? "Database connection is healthy" : "Database is not connected",
    data: {
      status: isHealthy ? "ok" : "unavailable",
      database: db,
      timestamp: new Date().toISOString(),
    },
  });
};
