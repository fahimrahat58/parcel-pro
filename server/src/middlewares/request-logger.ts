import type { NextFunction, Request, Response } from "express";

export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const start = Date.now();

  res.on("finish", () => {
    const durationMs = Date.now() - start;
    const path = req.originalUrl.split("?")[0] || req.path;
    console.log(`[http] ${req.method} ${path} ${res.statusCode} ${durationMs}ms`);
  });

  next();
};
