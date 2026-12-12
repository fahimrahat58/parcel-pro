import rateLimit from "express-rate-limit";
import { env } from "../config";
import { HTTP_STATUS } from "../constants/http-status";

const rateLimitResponse = {
  success: false,
  error: {
    code: "RATE_LIMITED",
    message: "Too many requests. Please try again later.",
  },
};

export const generalRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitResponse,
});

export const authRateLimiter = rateLimit({
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitResponse,
});

export const trackingRateLimiter = rateLimit({
  windowMs: env.TRACKING_RATE_LIMIT_WINDOW_MS,
  limit: env.TRACKING_RATE_LIMIT_MAX,
  statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitResponse,
});

// Dedicated limiter for anonymous public endpoints (branch directory / fee calculator).
// General /api/v1 limiter still applies as defense-in-depth; this adds a tighter per-endpoint cap.
export const publicRateLimiter = rateLimit({
  windowMs: env.PUBLIC_RATE_LIMIT_WINDOW_MS,
  limit: env.PUBLIC_RATE_LIMIT_MAX,
  statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitResponse,
});

export const paymentInitiationRateLimiter = rateLimit({
  windowMs: env.PAYMENT_RATE_LIMIT_WINDOW_MS,
  limit: env.PAYMENT_RATE_LIMIT_MAX,
  statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitResponse,
});

export const paymentCallbackRateLimiter = rateLimit({
  windowMs: env.PAYMENT_CALLBACK_RATE_LIMIT_WINDOW_MS,
  limit: env.PAYMENT_CALLBACK_RATE_LIMIT_MAX,
  statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: rateLimitResponse,
});
