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
    { name: "Branches", description: "Admin-only branch management (P3-H.1)." },
    { name: "AdminUsers", description: "Admin-only user management read endpoints (P3-H.3.2)." },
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
          "Staff (admin/operator) login. Generic invalid-credential errors do not reveal account existence. Admin login remains unchanged. Operator login is fail-closed and requires a stored branch assignment that references an existing active branch at authentication time. Missing assignment, invalid/nonexistent branch, inactive branch, or branch-validation unavailability is rejected with no session/tokens issued. Sets HttpOnly refresh cookie and CSRF cookie; returns access token + safe user profile.",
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
          "403": { description: "Account not active or operator branch assignment/validation failure (missing, invalid, inactive, or unavailable)", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "429": { description: "Rate limited", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "503": { description: "DB/transactions unavailable", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
        },
      },
    },
    "/auth/forgot-password": {
      post: {
        tags: ["Auth"],
        summary: "Request a password reset link",
        description:
          "Public endpoint. Accepts a normalized email and always returns the same generic 200 response for unknown, ineligible, and eligible accounts to prevent account enumeration. If password reset mailer configuration is unavailable, the endpoint fails closed with a uniform 503 before any account lookup. For eligible active customers, a one-time password-reset token is created in a MongoDB transaction, the raw token is emailed only after commit via the trusted configured reset URL base, and the raw token is never stored or returned. If SMTP delivery fails after token creation, the token is best-effort invalidated and the same generic 200 response is returned.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ForgotPasswordRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Generic non-enumerating response (sent, unknown, ineligible, or delivery failure after token creation).",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GenericSuccessResponse" },
              },
            },
          },
          "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "429": { description: "Rate limited", content: { "application/json": { schema: { $ref: "#/components/schemas/RateLimitResponse" } } } },
          "503": { description: "Mailer unavailable (preflight) or transactional storage unavailable", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
        },
      },
    },
    "/auth/reset-password": {
      post: {
        tags: ["Auth"],
        summary: "Reset a customer password using a one-time token",
        description:
          "Public endpoint. Validates a one-time password-reset token and sets a new local password for an eligible active customer account only. The operation is transactional and fail-closed: token consumption, password update, session/family revocation, and outstanding reset-token invalidation occur in the same MongoDB transaction. Successful reset revokes all active sessions, increments tokenVersion, clears lockout fields, preserves Google identity linkage, and does not issue access/refresh tokens.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ResetPasswordRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Password reset completed. User must sign in again.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GenericSuccessResponse" },
              },
            },
          },
          "400": { description: "Validation error or invalid/expired/used reset token (generic)", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "429": { description: "Rate limited", content: { "application/json": { schema: { $ref: "#/components/schemas/RateLimitResponse" } } } },
          "503": { description: "Transactional storage unavailable; reset fails closed", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
        },
      },
    },
    "/auth/google": {
      post: {
        tags: ["Auth"],
        summary: "Authenticate a customer with a Google ID token",
        description:
          "P3-F customer-only Google sign-in. The server verifies the Google ID token signature, audience (GOOGLE_CLIENT_ID), issuer, expiry, subject, email, and email_verified=true. No Google token is stored. Supports: new customer creation (no password), existing linked customer login, and safe atomic linking for an existing active local customer with the same verified email. Admin/operator accounts are never linked or authenticated here. Suspended/deactivated customers and identity conflicts are rejected with generic errors. On success sets the same HttpOnly refresh + CSRF cookies and returns the same access-token/session-bound response shape as local login.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/GoogleLoginRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Authenticated customer. Sets refresh/CSRF cookies.",
            headers: {
              "Set-Cookie": { description: "Refresh (HttpOnly) and CSRF cookies", schema: { type: "string" } },
            },
            content: { "application/json": { schema: { $ref: "#/components/schemas/AuthResponse" } } },
          },
          "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Google authentication failed (generic)", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Account not eligible (generic)", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "429": { description: "Rate limited", content: { "application/json": { schema: { $ref: "#/components/schemas/RateLimitResponse" } } } },
          "503": { description: "Google auth not configured or transactional storage unavailable", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
        },
      },
    },
    "/auth/refresh": {
      post: {
        tags: ["Auth"],
        summary: "Rotate the refresh session",
        description:
          "Requires a trusted `Origin`, the `pp_refresh` HttpOnly cookie, and the `X-CSRF-Token` header matching `pp_csrf`. The refresh token is read only from the cookie. Rotation is transactional and family replay detection applies: a replayed/revoked/expired token is rejected and may revoke the entire session family. Operator refresh is fail-closed and revalidates that the operator's stored branch assignment references an existing active branch inside the rotation transaction; invalid/inactive/missing assignment or branch-validation unavailability denies rotation and no replacement tokens are issued. New refresh and CSRF cookies are set on success.",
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
            description: "Untrusted Origin, CSRF failure, inactive account, or operator branch assignment/validation failure (missing, invalid, inactive, or unavailable)",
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
    "/branches": {
      get: {
        tags: ["Branches"],
        summary: "List branches (admin only)",
        description: "Returns paginated branches. Admin-only in P3-H.1.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "sortBy", in: "query", schema: { type: "string", enum: ["createdAt","updatedAt","name","code","district","area"], default: "createdAt" } },
          { name: "sortOrder", in: "query", schema: { type: "string", enum: ["asc","desc"], default: "desc" } },
          { name: "isActive", in: "query", schema: { type: "boolean" } },
          { name: "district", in: "query", schema: { type: "string" } },
          { name: "search", in: "query", schema: { type: "string" } }
        ],
        responses: {
          "200": { description: "Branches list", content: { "application/json": { schema: { $ref: "#/components/schemas/BranchListResponse" } } } },
          "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Unauthorized", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Forbidden (admin required)", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      },
      post: {
        tags: ["Branches"],
        summary: "Create branch (admin only)",
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateBranchRequest" } } } },
        responses: {
          "201": { description: "Branch created", content: { "application/json": { schema: { $ref: "#/components/schemas/BranchResponse" } } } },
          "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Unauthorized", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Forbidden (admin required)", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "409": { description: "Branch code conflict", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      }
    },
    "/branches/{id}": {
      get: {
        tags: ["Branches"],
        summary: "Get branch by id (admin only)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
        responses: {
          "200": { description: "Branch", content: { "application/json": { schema: { $ref: "#/components/schemas/BranchResponse" } } } },
          "400": { description: "Invalid id", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Unauthorized", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Forbidden", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "404": { description: "Not found", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      },
      patch: {
        tags: ["Branches"],
        summary: "Update branch (admin only)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/UpdateBranchRequest" } } } },
        responses: {
          "200": { description: "Branch updated", content: { "application/json": { schema: { $ref: "#/components/schemas/BranchResponse" } } } },
          "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Unauthorized", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Forbidden", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "404": { description: "Not found", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "409": { description: "Branch code conflict", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      }
    },
    "/branches/{id}/status": {
      patch: {
        tags: ["Branches"],
        summary: "Activate/deactivate branch (admin only)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/UpdateBranchStatusRequest" } } } },
        responses: {
          "200": { description: "Branch status updated", content: { "application/json": { schema: { $ref: "#/components/schemas/BranchResponse" } } } },
          "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Unauthorized", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Forbidden", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "404": { description: "Not found", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      }
    },
    "/admin/users": {
      get: {
        tags: ["AdminUsers"],
        summary: "List users (admin only)",
        description:
          "Returns a paginated list of users for admin management. Requires an authenticated active admin (Bearer access token). Supports server-side filtering, safe escaped search (name/email/phone only), explicit sort fields, and bounded pagination. Responses contain only admin-safe user DTO fields; password hashes, tokens, sessions, reset tokens, Google secrets, lockout internals, tokenVersion and other security metadata are never exposed.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, maximum: 10000, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "sortBy", in: "query", schema: { type: "string", enum: ["createdAt", "updatedAt", "name", "email", "role", "status", "lastLoginAt"], default: "createdAt" } },
          { name: "sortOrder", in: "query", schema: { type: "string", enum: ["asc", "desc"], default: "desc" } },
          { name: "role", in: "query", schema: { type: "string", enum: ["customer", "operator", "admin"] } },
          { name: "status", in: "query", schema: { type: "string", enum: ["active", "suspended", "deactivated"] } },
          { name: "branchId", in: "query", schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" }, description: "Filter by operator branch ObjectId" },
          { name: "search", in: "query", schema: { type: "string", minLength: 1, maxLength: 120 }, description: "Safe case-insensitive search across approved fields: name, email, phone" }
        ],
        responses: {
          "200": { description: "Users retrieved", content: { "application/json": { schema: { $ref: "#/components/schemas/AdminUserListResponse" } } } },
          "400": { description: "Invalid query / unknown field / invalid ObjectId", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Authentication required / invalid access token", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Admin account required", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      }
    },
    "/admin/users/staff": {
      post: {
        tags: ["AdminUsers"],
        summary: "Create staff user (admin only)",
        description:
          "Creates an operator/admin account using the existing admin-managed user flow. Requires an authenticated active admin. Only operator/admin roles are allowed. Operator requires an existing active branchId; admin must not receive branchId. Password is hashed server-side (never returned). Returns only the admin-safe user DTO.",
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateStaffUserRequest" } } } },
        responses: {
          "201": { description: "Staff user created", content: { "application/json": { schema: { $ref: "#/components/schemas/AdminUserResponse" } } } },
          "400": { description: "Validation error / invalid branchId / admin branch rejected", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Authentication required / invalid access token", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Admin account required / operator branch invalid or inactive", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "404": { description: "Branch not found (operator branch)", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "409": { description: "Email already exists", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      }
    },
    "/admin/users/{id}": {
      get: {
        tags: ["AdminUsers"],
        summary: "Get user by id (admin only)",
        description:
          "Returns a single user for admin management. Requires an authenticated active admin (Bearer access token). The :id param is validated as an ObjectId before database access. Returns a standard not-found error when the user does not exist. Response contains only admin-safe user DTO fields; sensitive/internal auth fields are never exposed.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }
        ],
        responses: {
          "200": { description: "User retrieved", content: { "application/json": { schema: { $ref: "#/components/schemas/AdminUserResponse" } } } },
          "400": { description: "Invalid user id", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Authentication required / invalid access token", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Admin account required", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "404": { description: "User not found", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      }
    },
    "/admin/users/{id}/status": {
      patch: {
        tags: ["AdminUsers"],
        summary: "Update user status (admin only)",
        description:
          "Updates a user's account status (active/suspended/deactivated). Requires an authenticated active admin. Preserves last-active-admin protection, operator-reactivation active-branch guard, per-user auth-state locking, tokenVersion invalidation, and transactional session/family revocation for security-sensitive changes. Reactivation does not resurrect old sessions. Returns only the admin-safe user DTO.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }
        ],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/UpdateUserStatusRequest" } } } },
        responses: {
          "200": { description: "User status updated", content: { "application/json": { schema: { $ref: "#/components/schemas/AdminUserResponse" } } } },
          "400": { description: "Validation error / invalid id / invalid status", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Authentication required / invalid access token", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Admin account required / operator branch required or inactive for reactivation", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "404": { description: "User not found", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "409": { description: "Last active admin cannot be suspended/deactivated", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      }
    },
    "/admin/users/{id}/branch": {
      patch: {
        tags: ["AdminUsers"],
        summary: "Assign operator branch (admin only)",
        description:
          "Reassigns an operator to an existing active branch. Requires an authenticated active admin. Only operator accounts may be reassigned. Same-branch assignment is a no-op. Real reassignment bumps tokenVersion and revokes active sessions/families in the same transaction. Returns only the admin-safe user DTO.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }
        ],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/AssignOperatorBranchRequest" } } } },
        responses: {
          "200": { description: "Operator branch updated", content: { "application/json": { schema: { $ref: "#/components/schemas/AdminUserResponse" } } } },
          "400": { description: "Validation error / invalid id / invalid branchId", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "401": { description: "Authentication required / invalid access token", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "403": { description: "Admin account required / branch inactive", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "404": { description: "User or branch not found", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          "409": { description: "Target is not an operator", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } }
        }
      }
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
      GoogleLoginRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          idToken: {
            type: "string",
            description: "Google ID token obtained by the client from Google Sign-In. Never logged or stored server-side.",
            example: "eyJhbGciOiJSUzI1NiIs...",
          },
        },
        required: ["idToken"],
      },
      ForgotPasswordRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          email: { type: "string", format: "email", maxLength: 254, example: "ayesha@example.com" },
        },
        required: ["email"],
      },
      ResetPasswordRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          token: { type: "string", minLength: 1, maxLength: 2048, example: "reset-token-from-email-link" },
          newPassword: { type: "string", minLength: 8, maxLength: 128, example: "NewCorrectHorseBatteryStaple1" },
        },
        required: ["token", "newPassword"],
      },
      UserProfile: {
        type: "object",
        properties: {
          id: { type: "string", example: "65f1f2f3f4f5f6f7f8f9f0a1" },
          name: { type: "string", example: "Ayesha Rahman" },
          email: { type: "string", format: "email", example: "ayesha@example.com" },
          phone: { type: "string", example: "+8801700000000" },
          role: { type: "string", enum: ["customer", "operator", "admin"], example: "customer" },
          status: { type: "string", enum: ["active", "suspended", "deactivated"], example: "active" },
          branchId: { type: "string", nullable: true, example: "65f1f2f3f4f5f6f7f8f9f0b2" },
          authProviders: { type: "array", items: { type: "string" }, example: ["local"] },
          isEmailVerified: { type: "boolean", example: false },
          mustChangePassword: { type: "boolean", example: false },
          lastLoginAt: { type: "string", format: "date-time" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
        required: ["id", "name", "email", "role", "status", "authProviders", "isEmailVerified", "mustChangePassword", "createdAt", "updatedAt"],
      },
      Branch: {
        type: "object",
        properties: {
          id: { type: "string", example: "65f1f2f3f4f5f6f7f8f9f0b2" },
          name: { type: "string", example: "Dhaka Mirpur Branch" },
          code: { type: "string", example: "DHK-MIR-01" },
          address: { type: "string", example: "Mirpur 10, Dhaka" },
          district: { type: "string", example: "Dhaka" },
          area: { type: "string", example: "Mirpur" },
          phone: { type: "string", example: "+8801700000000" },
          isActive: { type: "boolean", example: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
        required: ["id", "name", "code", "address", "isActive", "createdAt", "updatedAt"],
      },
      CreateBranchRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string", minLength: 2, maxLength: 120 },
          code: { type: "string", minLength: 2, maxLength: 32 },
          address: { type: "string", minLength: 3, maxLength: 500 },
          district: { type: "string", maxLength: 80 },
          area: { type: "string", maxLength: 80 },
          phone: { type: "string", minLength: 5, maxLength: 30 },
          isActive: { type: "boolean" },
        },
        required: ["name", "code", "address"],
      },
      UpdateBranchRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string", minLength: 2, maxLength: 120 },
          code: { type: "string", minLength: 2, maxLength: 32 },
          address: { type: "string", minLength: 3, maxLength: 500 },
          district: { type: "string", maxLength: 80 },
          area: { type: "string", maxLength: 80 },
          phone: { type: "string", minLength: 5, maxLength: 30 },
        },
      },
      UpdateBranchStatusRequest: {
        type: "object",
        additionalProperties: false,
        properties: { isActive: { type: "boolean" } },
        required: ["isActive"],
      },
      BranchResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Branch retrieved" },
          data: { type: "object", properties: { branch: { $ref: "#/components/schemas/Branch" } }, required: ["branch"] },
        },
        required: ["success", "message", "data"],
      },
      AdminUser: {
        type: "object",
        description: "Admin-safe user DTO. Excludes passwordHash, Google internals/secrets, tokenVersion, refresh/session/reset tokens, lockout internals, and other security metadata.",
        properties: {
          id: { type: "string", example: "65f1f2f3f4f5f6f7f8f9f0a1" },
          name: { type: "string", example: "Ayesha Rahman" },
          email: { type: "string", format: "email", example: "ayesha@example.com" },
          phone: { type: "string", example: "+8801700000000" },
          role: { type: "string", enum: ["customer", "operator", "admin"], example: "operator" },
          status: { type: "string", enum: ["active", "suspended", "deactivated"], example: "active" },
          branchId: { type: "string", example: "65f1f2f3f4f5f6f7f8f9f0b2" },
          authProviders: { type: "array", items: { type: "string", enum: ["local", "google"] }, example: ["local"] },
          isEmailVerified: { type: "boolean", example: false },
          mustChangePassword: { type: "boolean", example: false },
          lastLoginAt: { type: "string", format: "date-time" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" }
        },
        required: ["id", "name", "email", "role", "status", "authProviders", "isEmailVerified", "mustChangePassword", "createdAt", "updatedAt"]
      },
      AdminUserResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "User retrieved" },
          data: { type: "object", properties: { user: { $ref: "#/components/schemas/AdminUser" } }, required: ["user"] }
        },
        required: ["success", "message", "data"]
      },
      AdminUserListResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Users retrieved" },
          data: {
            type: "object",
            properties: {
              items: { type: "array", items: { $ref: "#/components/schemas/AdminUser" } },
              meta: {
                type: "object",
                properties: {
                  page: { type: "integer", example: 1 },
                  limit: { type: "integer", example: 20 },
                  total: { type: "integer", example: 42 },
                  pages: { type: "integer", example: 3 },
                  sortBy: { type: "string", example: "createdAt" },
                  sortOrder: { type: "string", enum: ["asc", "desc"], example: "desc" }
                },
                required: ["page", "limit", "total", "pages", "sortBy", "sortOrder"]
              }
            },
            required: ["items", "meta"]
          }
        },
        required: ["success", "message", "data"]
      },
      CreateStaffUserRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string", minLength: 2, maxLength: 100, example: "Operator One" },
          email: { type: "string", format: "email", maxLength: 254, example: "operator@example.com" },
          phone: { type: "string", minLength: 5, maxLength: 30, example: "+8801700000000" },
          role: { type: "string", enum: ["operator", "admin"], example: "operator" },
          branchId: { type: "string", pattern: "^[a-fA-F0-9]{24}$", description: "Required when role=operator; must be omitted for admin" },
          password: { type: "string", minLength: 8, maxLength: 128, example: "StrongPass123!" },
          mustChangePassword: { type: "boolean", default: true, example: true }
        },
        required: ["name", "email", "role", "password"]
      },
      UpdateUserStatusRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          status: { type: "string", enum: ["active", "suspended", "deactivated"], example: "suspended" }
        },
        required: ["status"]
      },
      AssignOperatorBranchRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          branchId: { type: "string", pattern: "^[a-fA-F0-9]{24}$", example: "65f1f2f3f4f5f6f7f8f9f0b2" }
        },
        required: ["branchId"]
      },
      BranchListResponse: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          message: { type: "string", example: "Branches retrieved" },
          data: {
            type: "object",
            properties: {
              items: { type: "array", items: { $ref: "#/components/schemas/Branch" } },
              meta: {
                type: "object",
                properties: {
                  page: { type: "integer" }, limit: { type: "integer" }, total: { type: "integer" }, totalPages: { type: "integer" }, sortBy: { type: "string" }, sortOrder: { type: "string" },
                },
                required: ["page","limit","total","totalPages","sortBy","sortOrder"],
              },
            },
            required: ["items","meta"],
          },
        },
        required: ["success", "message", "data"],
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
  },
};
