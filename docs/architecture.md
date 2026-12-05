# ParcelPro — System Architecture

**Project:** ParcelPro | **Client:** Bangla Express Courier Ltd.  
**Phase:** 00 — Business Analysis & System Design

---

## 1. Architecture Goals

- Support courier operations across Bangladesh with clear role/branch boundaries.
- Keep frontend and backend as separate applications with a strict API boundary.
- Use a modular monolithic backend for delivery speed and maintainability (MVP-appropriate).
- Make business-critical flows auditable, secure, and idempotent (parcel events, payments).
- Enable future scaling (more branches, reporting load) without premature microservices.

---

## 2. Overall System Architecture

```text
+---------------------------+            HTTPS/JSON             +------------------------------+
|   Frontend (Next.js)      |  <----------------------------->  |   Backend (Express API)      |
|   App Router, TS          |     JWT Bearer + Cookies? [TBD]   |   Node.js, TS, Modular       |
|   Tailwind + shadcn/ui    |                                   |   Monolith                   |
|   RHF + Zod + TanStack    |                                   |   Zod validation             |
|   Recharts                |                                   |   JWT auth + RBAC            |
+---------------------------+                                   +---------------+--------------+
        |  (no DB access)                                                     |
        |                                                                     | Mongoose
        |                                                                     v
        |                                                           +------------------+
        |                                                           |    MongoDB       |
        |                                                           |  (replica set    |
        |                                                           |   recommended    |
        |                                                           |   for txns)      |
        |                                                           +------------------+
        |
        |  Browser redirect (hosted checkout)
        v
+---------------------------+            IPN (server-to-server)  +------------------------------+
|   SSLCommerz Hosted       |  --------------------------------> | Backend /payments/ipn        |
|   Checkout (Sandbox)      |  <-------------------------------- | validates via Validation API  |
+---------------------------+            Validation API          +------------------------------+
```

### Key boundaries
- **Frontend**: presentation, client-side form validation (UX only), data fetching/caching via TanStack Query. No business rules of record.
- **Backend**: source of truth for auth, authorization, pricing/amounts, workflow transitions, payment verification, audit/events.
- **MongoDB**: accessed only by backend via Mongoose models.
- **SSLCommerz**: hosted checkout for card/mobile banking; backend initiates session, receives IPN, validates server-to-server.

---

## 3. Frontend / Backend Separation

| Concern | Frontend (Next.js) | Backend (Express) |
|---|---|---|
| Rendering/UI | Yes (App Router) | No |
| Form UX validation | Yes (RHF + Zod) | No (not authoritative) |
| Business validation | No | Yes (Zod + service rules) |
| Auth decisions | Stores token/session for UX; route guards | Issues/verifies JWT, enforces RBAC/resource/branch |
| Payment amount/status | Displays only | Computes amount, verifies with SSLCommerz |
| DB access | Never | Only |
| Secrets | None | SSLCommerz creds, JWT secret, DB URI |

**Deployment model:** two separate deployables (e.g., `frontend/` and `backend/`) with independent build/start pipelines and environment config. CORS configured to allow only the frontend origin(s).

---

## 4. Modular Monolithic Backend

A single Express application organized by domain modules. Each module owns its internal layers and exposes a small public interface (routes/service exports) to the app.

### Proposed module layout
```text
backend/src/
  app.ts                    # express app wiring
  server.ts                 # boot, DB connect, graceful shutdown
  config/                   # env, constants
  core/                     # cross-cutting: errors, middleware, utils, logger, db
  modules/
    auth/                   # login, register, token, password flows
    users/                  # user profile/admin user management
    branches/               # branch CRUD, assignment
    parcels/                # booking, tracking, status workflow
    parcel-events/          # immutable event log (may be submodule of parcels)
    payments/               # SSLCommerz init, IPN, validation, reconciliation
    cod/                    # COD collection/settlement records (or within parcels/payments)
    reports/                # aggregated queries for dashboards
    audit/                  # audit log write/query
  routes/                   # mounts module routers
  docs/                     # swagger setup
```

### Module responsibilities

| Module | Responsibility | Owns |
|---|---|---|
| `auth` | Registration, login, JWT issuance/refresh (if used), password hashing, suspension check | auth routes/controllers/services/validations |
| `users` | Profile, admin user management, role/branch assignment, suspension | user model & admin/user services |
| `branches` | Branch CRUD, active status, branch lookup | branch model & services |
| `parcels` | Parcel CRUD (bounded), booking, tracking lookup, status transition orchestration | parcel model, booking/pricing hook, status rules |
| `parcel-events` | Append-only event creation and timeline queries | parcelEvent model; no update/delete API |
| `payments` | SSLCommerz session init, IPN endpoint, validation API call, payment records, idempotency | payment model, gateway adapter |
| `cod` | COD amount due/collected, collection records, settlement status | COD fields/records (may live in parcel + cod ledger) |
| `reports` | Read-optimized aggregations for dashboards | query services (no owned business state) |
| `audit` | Security/business audit trail | auditLog model, write helpers |

**Rule:** a module may call another module only through its service/public interface (no reaching into another module's model directly except via explicit shared pattern). Shared concerns go in `core/`.

### Cross-cutting core
- `core/errors`: AppError classes, error codes, global error handler.
- `core/middleware`: auth (JWT verify), requireRole, requireBranchAccess, validateRequest(Zod), rateLimit, requestId, notFound.
- `core/db`: mongoose connect, transaction helper.
- `core/utils`: asyncHandler, pagination, pick, idempotency key helpers.
- `core/logger`: structured logger.

---

## 5. Request Lifecycle

```text
HTTP Request
  -> requestId + logging middleware
  -> rate limiter (route-specific)
  -> CORS / body parsing / security headers
  -> auth middleware (JWT verify, load user status)        [protected routes]
  -> RBAC middleware (role check)                          [protected routes]
  -> resource/branch authorization                         [where applicable]
  -> Zod validation middleware (params/query/body)
  -> controller (thin: parse request, call service, send response)
  -> service (business rules, DB operations, transactions)
  -> model/repository (Mongoose)
  -> response serializer
  -> global error handler (AppError / Zod / Mongoose / unknown)
```

### Controller rule
Controllers: no business decisions, no direct DB queries beyond trivial delegation (prefer none), no payment/tracking logic. They map HTTP <-> service calls.

### Service rule
Services: enforce business rules, authorization checks requiring data (resource ownership/branch), state machine transitions, idempotency, transactions, and event/audit emission.

---

## 6. External Integrations

### 6.1 SSLCommerz (Payment Gateway)
- **Mode:** Sandbox first; production via config switch.
- **Integration type:** Hosted checkout (redirect) + server-to-server IPN + Order Validation API.
- **Backend responsibilities:**
  - Create payment attempt and gateway session with server-computed amount.
  - Store `tran_id`/session identifiers.
  - Expose IPN callback endpoint (publicly reachable by SSLCommerz, but verified).
  - Validate IPN payload via SSLCommerz Order Validation API before finalizing.
  - Update payment/parcel state idempotently.
- **Frontend responsibilities:** redirect user to gateway URL returned by backend; show pending/success/fail result page based on backend-confirmed status (never trust redirect params alone).

### 6.2 MongoDB
- Mongoose ODM. Indexes defined in schemas. Transactions used for atomic multi-document updates (requires replica set; see risks).

### 6.3 Email/SMS (Potential)
- **Not in current brief.** If added, integrate via a notification module/adapter behind an interface; do not couple business logic to provider.

---

## 7. Data Flow (Key Scenarios)

### 7.1 Customer prepaid booking
1. Customer submits booking -> backend validates, calculates charge, creates parcel (pending/payment-pending state per rule), creates parcel event.
2. Backend creates payment attempt + SSLCommerz session (amount from DB) -> returns gateway URL.
3. Customer pays on SSLCommerz.
4. SSLCommerz calls IPN -> backend validates with Validation API, verifies amount/tran_id, idempotently marks payment success, updates parcel, appends events/audit.
5. Frontend polls/queries backend for confirmed payment status.

### 7.2 Operator status update (same-branch)
1. Operator requests status change -> backend verifies JWT/role/branch ownership, validates transition against state machine.
2. Service updates parcel in transaction, appends immutable parcel event (and audit log).
3. Response returns updated parcel + latest event.

### 7.3 Public tracking
1. Visitor submits tracking ID -> backend returns sanitized tracking timeline/status (no PII beyond what policy allows).

---

## 8. API Design Principles

- RESTful, resource-oriented endpoints under `/api/v1`.
- Consistent response envelope (e.g., `success`, `data`, `message`, `meta` for pagination).
- Consistent error envelope (e.g., `success:false`, `error.code`, `error.message`, `error.details`).
- Pagination/filter/sort query params for lists.
- Swagger/OpenAPI generated/maintained alongside routes.
- Idempotency-Key support considered for payment initiation and sensitive POSTs. **[ASSUMPTION]**

---

## 9. Environment & Configuration

- Separate `.env` files per app; `.env.example` committed, secrets not committed.
- Backend config validates required env vars at startup (Zod).
- Key env vars: `PORT`, `MONGO_URI`, `JWT_*`, `CORS_ORIGIN`, `SSLCOMMERZ_*`, `APP_URL`, `API_URL`.

---

## 10. Architectural Risks

- **R-01:** Missing full brief may cause model/workflow mismatch (mitigated by Phase 00 questions).
- **R-02:** MongoDB transactions unavailable on standalone MongoDB (mitigated: use replica set; design fallback compensating logic carefully where safe).
- **R-03:** IPN delivery can be delayed/duplicated/out-of-order (mitigated: idempotent handlers, validation API, reconciliation).
- **R-04:** Same-branch-only rule may conflict with real operations (needs confirmation).
- **R-05:** Amount tampering if any amount accepted from client (mitigated: server-side pricing/amount authority).

---

## 11. Decision Log (Phase 00)

| ID | Decision | Rationale | Status |
|---|---|---|---|
| D-01 | Separate frontend/backend apps | Brief requirement; clear security boundary | Confirmed by brief |
| D-02 | Modular monolith backend | Brief requirement; right-sized for MVP | Confirmed by brief |
| D-03 | MongoDB + Mongoose | Brief requirement | Confirmed by brief |
| D-04 | SSLCommerz hosted checkout + IPN + validation | Brief requirement | Confirmed by brief |
| D-05 | JWT auth | Brief requirement; token revocation details TBD | Partially confirmed |
| D-06 | Append-only parcel events & audit logs | Brief + integrity needs | Confirmed by brief |
| D-07 | Server-computed payable amounts | Payment security rule | Confirmed by brief |
| D-08 | API versioning `/api/v1` | Maintainability | Proposed (confirm) |
| D-09 | Replica set MongoDB for transactions | Needed for atomic payment updates | Proposed (confirm) |
