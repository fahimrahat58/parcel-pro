import "dotenv/config";
import { z } from "zod";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  process.env.NODE_ENV = "test";
  process.env.PORT = "5000";
  process.env.MONGO_URI = "mongodb://127.0.0.1:27017/parcelpro_test";
  process.env.CORS_ORIGIN = "http://localhost:3000";
  process.env.APP_NAME = "ParcelPro API";
  process.env.JWT_ACCESS_SECRET = "test-access-secret-at-least-32-characters-long";
  process.env.JWT_ACCESS_EXPIRES_IN = "15m";
  process.env.REFRESH_TOKEN_EXPIRES_DAYS = "7";
  process.env.REFRESH_TOKEN_COOKIE_NAME = "pp_refresh";
  process.env.CSRF_COOKIE_NAME = "pp_csrf";
  process.env.COOKIE_SECURE = "false";
  process.env.COOKIE_SAME_SITE = "strict";
  process.env.TRUST_PROXY = "false";
  process.env.PASSWORD_RESET_TOKEN_EXPIRES_MINUTES = "30";
  process.env.PASSWORD_RESET_URL_BASE = "http://localhost:3000/reset-password";
  process.env.RATE_LIMIT_WINDOW_MS = "900000";
  process.env.RATE_LIMIT_MAX = "100";
  process.env.AUTH_RATE_LIMIT_WINDOW_MS = "900000";
  process.env.AUTH_RATE_LIMIT_MAX = "10";
});

beforeEach(() => {
  vi.resetModules();
});

describe("Validation and error handling", () => {
  it("validateRequest returns consistent 400 for invalid body", async () => {
    const { Router } = await import("express");
    const { validateRequest } = await import("../middlewares/validate-request");
    const { asyncHandler } = await import("../utils/asyncHandler");
    const express = (await import("express")).default;

    const testApp = express();
    testApp.use(express.json());
    const router = Router();
    router.post(
      "/t",
      validateRequest({ body: z.object({ name: z.string().min(1).max(100) }) }),
      asyncHandler(async (_req, res) => {
        res.status(200).json({ success: true, message: "ok", data: {} });
      }),
    );
    testApp.use(router);
    const { notFoundHandler } = await import("../middlewares/not-found");
    const { errorHandler } = await import("../middlewares/error-handler");
    testApp.use(notFoundHandler);
    testApp.use(errorHandler);

    const res = await request(testApp).post("/t").send({ name: "" });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toBe("Validation failed");
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  it("validateRequest validates query and params", async () => {
    const { Router } = await import("express");
    const { validateRequest } = await import("../middlewares/validate-request");
    const { asyncHandler } = await import("../utils/asyncHandler");
    const express = (await import("express")).default;

    const testApp = express();
    const router = Router();
    router.get(
      "/items/:id",
      validateRequest({
        params: z.object({ id: z.uuid() }),
        query: z.object({ page: z.coerce.number().int().min(1).max(100) }),
      }),
      asyncHandler(async (req, res) => {
        res.status(200).json({ success: true, message: "ok", data: { id: req.params.id } });
      }),
    );
    testApp.use(router);
    const { notFoundHandler } = await import("../middlewares/not-found");
    const { errorHandler } = await import("../middlewares/error-handler");
    testApp.use(notFoundHandler);
    testApp.use(errorHandler);

    const res = await request(testApp).get("/items/not-a-uuid?page=0");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("validateRequest enforces array size limits (defense in depth)", async () => {
    const { Router } = await import("express");
    const { validateRequest } = await import("../middlewares/validate-request");
    const { asyncHandler } = await import("../utils/asyncHandler");
    const express = (await import("express")).default;

    const testApp = express();
    testApp.use(express.json());
    const router = Router();
    router.post(
      "/bulk",
      validateRequest({
        body: z.object({
          items: z.array(z.object({ id: z.string().min(1).max(50) })).min(1).max(2),
        }),
      }),
      asyncHandler(async (_req, res) => {
        res.status(200).json({ success: true, message: "ok", data: {} });
      }),
    );
    testApp.use(router);
    const { notFoundHandler } = await import("../middlewares/not-found");
    const { errorHandler } = await import("../middlewares/error-handler");
    testApp.use(notFoundHandler);
    testApp.use(errorHandler);

    const res = await request(testApp)
      .post("/bulk")
      .send({ items: [{ id: "1" }, { id: "2" }, { id: "3" }] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns centralized error response for unexpected errors", async () => {
    const express = (await import("express")).default;
    const { errorHandler } = await import("../middlewares/error-handler");
    const { notFoundHandler } = await import("../middlewares/not-found");

    const app = express();
    app.get("/boom", () => {
      throw new Error("boom");
    });
    app.use(notFoundHandler);
    app.use(errorHandler);

    const res = await request(app).get("/boom");

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.error.message).toBe("Internal server error");
    expect(res.body.error.code).toBe("INTERNAL_SERVER_ERROR");
  });
});
