export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "ParcelPro API",
    version: "1.0.0",
    description:
      "ParcelPro backend API documentation. Includes foundation/health endpoints and P3-D customer local authentication.",
  },
  servers: [
    {
      url: "/api/v1",
      description: "API v1",
    },
  ],
  tags: [
    { name: "Health", description: "Service health endpoints" },
    {
      name: "Auth",
      description:
        "Customer local authentication. Access tokens are returned in JSON as short-lived JWTs. Refresh and CSRF tokens are delivered only as cookies.",
    },
  ],
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Application health check",
        description:
          "Returns application health information. This endpoint is independent of MongoDB connectivity.",
        responses: {
          "200": {
            description: "Application is healthy",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AppHealthResponse" },
              },
            },
          },
        },
      },
    },
    "/health/db": {
      get: {
        tags: ["Health"],
        summary: "Database health check",
        description: "Returns MongoDB connectivity status.",
        responses: {
          "200": {
            description: "Database is connected",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/DbHealthResponse" },
              },
            },
          },
          "503": {
            description: "Database is disconnected",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/DbHealthResponse" },
              },
            },
          },
        },
      },
    },
    "/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a customer account",
        description:
          "Creates a local customer account. The server always assigns role `customer` and status `active`; privileged fields are rejected by strict validation. The response is intentionally identical for new and duplicate emails to prevent account enumeration.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RegisterRequest" },
            },
          },
        },
        responses: {
          "201": {
            description:
              "Registration request accepted. The same response is returned when the email already exists.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GenericSuccessResponse" },
              },
            },
          },
          "400": {
            description: "Validation error (including privileged/unknown fields)",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "429": {
            description: "Rate limited",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/RateLimitResponse" },
              },
            },
          },
        },
      },
    },
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Customer login",
        description:
          "Authenticates an active local customer account. On success returns a 15-minute access JWT in JSON and sets the HttpOnly refresh cookie plus the readable CSRF cookie. Invalid credentials use a generic error. Raw refresh tokens are never returned in JSON.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
            },
          },
        },
        responses: {
          "200": {
            description:
              "Authenticated. Sets `pp_refresh` (HttpOnly, SameSite, path `/api/v1/auth`) and `pp_csrf` (readable, same-origin/CSRF) cookies.",
            headers: {
              "Set-Cookie": {
                description: "Refresh (HttpOnly) and CSRF (readable) cookies",
                schema: { type: "string" },
              },
            },
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AuthResponse" },
              },
            },
          },
          "400": {
            description: "Validation error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "401": {
            description: "Generic invalid credentials",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "403": {
            description: "Account suspended/deactivated or not a customer account",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "429": {
            description: "Rate limited",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/RateLimitResponse" },
              },
            },
          },
          "503": {
            description: "Transactional storage unavailable; login fails closed",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/auth/staff/login": {
      post: {
        tags: ["Auth"],
        summary: "Authenticate an admin or operator",
        description:
          "Staff (admin/operator) login. Generic invalid-credential errors do not reveal account existence. Operator login is fail-closed until the real Branch module exists and validates the assigned branch exists and is active (a non-empty branchId is not sufficient). Sets HttpOnly refresh cookie and CSRF cookie; returns access token + safe user profile.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Login successful",
            headers: {
              "Set-Cookie": {
                description: "Sets HttpOnly refresh cookie and readable CSRF cookie.",
                schema: { type: "string" },
              },
            },
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AuthSuccessResponse" },
              },
            },
          },
          "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Invalid credentials (generic)", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Account not active or operator branch validation unavailable", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "429": { description: "Rate limited", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "503": { description: "DB/transactions unavailable", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
        },
      },
    },
    "/auth/refresh": {
      post: {
        tags: ["Auth"],
        summary: "Rotate the refresh session",
        description:
          "Requires a trusted `Origin`, the `pp_refresh` HttpOnly cookie, and the `X-CSRF-Token` header matching `pp_csrf`. The refresh token is read only from the cookie. Rotation is transactional and family replay detection applies: a replayed/revoked/expired token is rejected and may revoke the entire session family. New refresh and CSRF cookies are set on success.",
        parameters: [{ $ref: "#/components/parameters/CsrfHeader" }],
        responses: {
          "200": {
            description: "Rotated session. Sets new `pp_refresh` and `pp_csrf` cookies.",
            headers: {
              "Set-Cookie": {
                description: "Rotated refresh (HttpOnly) and CSRF (readable) cookies",
                schema: { type: "string" },
              },
            },
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AuthResponse" },
              },
            },
          },
          "401": {
            description: "Missing, expired, revoked, replayed, or invalid session",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "403": {
            description: "Untrusted Origin, CSRF failure, or inactive account",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "429": {
            description: "Rate limited",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/RateLimitResponse" },
              },
            },
          },
          "503": {
            description: "Transaction unavailable; refresh fails closed",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Logout current session",
        description:
          "Requires a trusted `Origin` and `X-CSRF-Token` when the refresh cookie is present. Revokes the current session family and clears both auth cookies using matching cookie options. Safe to repeat; a request without a refresh cookie still succeeds and clears cookies.",
        parameters: [{ $ref: "#/components/parameters/CsrfHeader" }],
        responses: {
          "200": {
            description: "Logged out (idempotent). Clears `pp_refresh` and `pp_csrf`.",
            headers: {
              "Set-Cookie": {
                description: "Expired refresh and CSRF cookies",
                schema: { type: "string" },
              },
            },
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GenericSuccessResponse" },
              },
            },
          },
          "403": {
            description: "Untrusted Origin or CSRF failure",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/auth/logout-all": {
      post: {
        tags: ["Auth"],
        summary: "Logout all customer sessions",
        description:
          "Requires a Bearer access token. Atomically revokes every refresh session for the customer and increments `tokenVersion`, invalidating already-issued access tokens. Clears the current browser auth cookies.",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": {
            description: "All sessions revoked and access tokens invalidated.",
            headers: {
              "Set-Cookie": {
                description: "Expired refresh and CSRF cookies",
                schema: { type: "string" },
              },
            },
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GenericSuccessResponse" },
              },
            },
          },
          "401": {
            description: "Missing/invalid/invalidated access token",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "403": {
            description: "Inactive account or CSRF/Origin rejected",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "503": {
            description: "Transaction unavailable; logout-all fails closed",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get the current authenticated user profile",
        description:
          "Returns only safe profile fields for the authenticated active user (customer/admin/operator). Password hash, Google identity internals, refresh/CSRF hashes, tokenVersion, lockout, and other internal security fields are never exposed.",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": {
            description: "Current user profile",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/CurrentUserResponse" },
              },
            },
          },
          "401": {
            description: "Missing/invalid/invalidated access token",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "403": {
            description: "Inactive account",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Short-lived access token returned by login/refresh.",
      },
    },
    parameters: {
      CsrfHeader: {
        name: "X-CSRF-Token",
        in: "header",
        required: true,
        description: "Must exactly match the readable `pp_csrf` cookie (double-submit CSRF protection).",
        schema: { type: "string" },
      },
    },
    schemas: {
      AppHealthResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Application is healthy" },
          data: {
            type: "object",
            properties: {
              status: { type: "string", example: "ok" },
              service: { type: "string", example: "ParcelPro API" },
              environment: { type: "string", example: "development" },
              timestamp: { type: "string", format: "date-time" },
              uptimeSeconds: { type: "integer", example: 12 },
            },
            required: ["status", "service", "environment", "timestamp", "uptimeSeconds"],
          },
        },
        required: ["success", "message", "data"],
      },
      DbHealthResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Database connection is healthy" },
          data: {
            type: "object",
            properties: {
              status: { type: "string", example: "ok" },
              database: {
                type: "object",
                properties: {
                  connected: { type: "boolean", example: true },
                  state: {
                    type: "string",
                    enum: ["disconnected", "connected", "connecting", "disconnecting", "unknown"],
                    example: "connected",
                  },
                  readyState: { type: "integer", example: 1 },
                },
                required: ["connected", "state", "readyState"],
              },
              timestamp: { type: "string", format: "date-time" },
            },
            required: ["status", "database", "timestamp"],
          },
        },
        required: ["success", "message", "data"],
      },
      RegisterRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string", minLength: 2, maxLength: 100, example: "Ayesha Rahman" },
          email: { type: "string", format: "email", maxLength: 254, example: "ayesha@example.com" },
          password: { type: "string", minLength: 8, maxLength: 128, example: "CorrectHorseBatteryStaple1" },
          phone: { type: "string", minLength: 5, maxLength: 30, example: "+8801700000000" },
        },
        required: ["name", "email", "password"],
      },
      LoginRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          email: { type: "string", format: "email", example: "ayesha@example.com" },
          password: { type: "string", example: "CorrectHorseBatteryStaple1" },
        },
        required: ["email", "password"],
      },
      CustomerProfile: {
        type: "object",
        properties: {
          id: { type: "string", example: "65f1f2f3f4f5f6f7f8f9f0a1" },
          name: { type: "string", example: "Ayesha Rahman" },
          email: { type: "string", format: "email", example: "ayesha@example.com" },
          phone: { type: "string", example: "+8801700000000" },
          role: { type: "string", enum: ["customer"], example: "customer" },
          status: { type: "string", enum: ["active"], example: "active" },
          authProviders: { type: "array", items: { type: "string" }, example: ["local"] },
          isEmailVerified: { type: "boolean", example: false },
          mustChangePassword: { type: "boolean", example: false },
          lastLoginAt: { type: "string", format: "date-time" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "name",
          "email",
          "role",
          "status",
          "authProviders",
          "isEmailVerified",
          "mustChangePassword",
          "createdAt",
          "updatedAt",
        ],
      },
      AuthResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Authentication successful" },
          data: {
            type: "object",
            properties: {
              accessToken: { type: "string", description: "Short-lived JWT access token" },
              tokenType: { type: "string", example: "Bearer" },
              expiresInSeconds: { type: "integer", example: 900 },
              user: { $ref: "#/components/schemas/UserProfile" },
            },
            required: ["accessToken", "tokenType", "expiresInSeconds", "user"],
          },
        },
        required: ["success", "message", "data"],
      },
      CurrentUserResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Current user" },
          data: {
            type: "object",
            properties: {
              user: { $ref: "#/components/schemas/UserProfile" },
            },
            required: ["user"],
          },
        },
        required: ["success", "message", "data"],
      },
      GenericSuccessResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string" },
          data: { nullable: true, example: null },
        },
        required: ["success", "message", "data"],
      },
      ErrorResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: false },
          message: { type: "string", example: "Validation failed" },
          error: {
            type: "object",
            properties: {
              code: { type: "string", example: "VALIDATION_ERROR" },
              message: { type: "string", example: "Validation failed" },
              details: {},
            },
            required: ["code"],
          },
        },
        required: ["success", "message", "error"],
      },
      RateLimitResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: false },
          error: {
            type: "object",
            properties: {
              code: { type: "string", example: "RATE_LIMITED" },
              message: { type: "string", example: "Too many requests. Please try again later." },
            },
            required: ["code", "message"],
          },
        },
        required: ["success", "error"],
      },
    },
  },
};
