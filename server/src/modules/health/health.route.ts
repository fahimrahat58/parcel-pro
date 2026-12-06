import { Router } from "express";
import { getAppHealth, getDbHealth } from "./health.controller";

export const healthRouter = Router();

healthRouter.get("/", getAppHealth);
healthRouter.get("/db", getDbHealth);
