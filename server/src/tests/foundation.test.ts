import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const setBaseEnv = () => {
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
};

beforeAll(() => {
  setBaseEnv();
});

beforeEach(() => {
  vi.resetModules();
  setBaseEnv();
});

describe("Foundation endpoints", () => {
  it("GET /api/v1/health returns app health and is independent of DB", async () => {
    const { createApp } = await import("../app");
    const app = createApp();

    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe("Application is healthy");
    expect(res.body.data.status).toBe("ok");
    expect(res.body.data.service).toBe("ParcelPro API");
    expect(typeof res.body.data.uptimeSeconds).toBe("number");
  });

  it("GET /api/v1/health/db returns 503 when disconnected", async () => {
    const mongoose = (await import("mongoose")).default;
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }

    const { createApp } = await import("../app");
    const app = createApp();

    const res = await request(app).get("/api/v1/health/db");

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe("Database is not connected");
    expect(res.body.data.status).toBe("unavailable");
    expect(res.body.data.database.connected).toBe(false);
  });

  it("GET /api/v1/health/db returns 200 when DB is connected (mocked connection state)", async () => {
    const mongoose = (await import("mongoose")).default;
    const original = mongoose.connection.readyState;
    Object.defineProperty(mongoose.connection, "readyState", { value: 1, configurable: true });

    const { createApp } = await import("../app");
    const app = createApp();
    const res = await request(app).get("/api/v1/health/db");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database.connected).toBe(true);
    expect(res.body.data.database.state).toBe("connected");

    Object.defineProperty(mongoose.connection, "readyState", { value: original, configurable: true });
  });

  it("returns consistent 404 response for unknown routes", async () => {
    const { createApp } = await import("../app");
    const app = createApp();

    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("RESOURCE_NOT_FOUND");
    expect(res.body.error.message).toContain("Route not found");
  });

  it("returns 400 for malformed JSON body", async () => {
    const { createApp } = await import("../app");
    const app = createApp();

    const res = await request(app)
      .post("/api/v1/health")
      .set("Content-Type", "application/json")
      .send("{ bad json");

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("INVALID_JSON");
    expect(res.body.error.message).toBe("Invalid JSON request body");
  });
});
