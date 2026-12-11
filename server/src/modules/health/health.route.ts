import { Router } from "express";
import { getAppHealth, getDbHealth, getReady } from "./health.controller";

export const healthRouter = Router();

healthRouter.get("/", getAppHealth);
healthRouter.get("/db", getDbHealth);

export const readyRouter = Router();
readyRouter.get("/", getReady);
