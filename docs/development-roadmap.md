# ParcelPro â€” Development Roadmap

**Project:** ParcelPro | **Client:** Bangla Express Courier Ltd.  
**Phase:** 00 â€” Business Analysis & System Design

> This roadmap is proposed based on the known brief. It must be adjusted after client answers to the open questions in `requirements.md`.

---

## 1. Delivery Strategy

- Build in small, testable phases.
- Keep frontend and backend as separate apps from day one.
- Deliver backend correctness (auth, workflow, payments) before UI polish.
- Do not implement future-phase features prematurely.
- Gate each phase with acceptance criteria and manual test steps.

---

## 2. Phases

### Phase 00 â€” Business Analysis & System Design (Current)
**Goal:** produce technical blueprint and identify unknowns.

**Deliverables:**
- `/docs/requirements.md`
- `/docs/architecture.md`
- `/docs/database-design.md`
- `/docs/parcel-workflow.md`
- `/docs/payment-workflow.md`
- `/docs/security.md`
- `/docs/api-documentation.md`
- `/docs/ui-ux-plan.md`
- `/docs/development-roadmap.md`

**Acceptance criteria:**
- Docs exist and cover required topics.
- Conflicts/missing questions documented.
- No business decisions silently assumed.

**Dependencies:** client brief/clarifications.

---

### Phase 01 â€” Project Foundation & Repo Bootstrap
**Goal:** create separate frontend/backend foundations with tooling.

**Scope:**
- Create `frontend/` (Next.js App Router, TS, Tailwind, shadcn/ui base).
- Create `backend/` (Node/Express TS modular structure).
- Configure strict TS, ESLint, formatting, env validation templates.
- Add core scripts: dev/build/lint/typecheck/test.
- Add basic README and local run instructions.
- Backend health/readiness endpoints; frontend landing shell.

**Acceptance criteria:**
- Both apps install and run independently.
- Typecheck/lint pass.
- No DB/business features beyond foundation.

**Dependencies:** Phase 00 approval.

---

### Phase 02 â€” Backend Core (Auth, Users, Branches)
**Goal:** secure identity and organization foundation.

**Scope:**
- MongoDB connection/config.
- Core middleware: error handler, validation, auth, RBAC.
- User/branch schemas and indexes.
- Auth: register/login/me, password hashing, JWT.
- Admin user/branch management endpoints.
- Operator branch assignment and suspension handling.
- Swagger base setup.

**Acceptance criteria:**
- Auth works; suspended user blocked.
- RBAC and branch assignment enforced.
- Swagger documents implemented endpoints.

**Dependencies:** Phase 01, DB env.

---

### Phase 03 â€” Parcel Domain & Workflow
**Goal:** implement parcel booking, tracking, and state machine.

**Scope:**
- Parcel and parcel_event schemas/indexes.
- Tracking ID generation.
- Booking creation (per confirmed rules).
- Public tracking endpoint (sanitized).
- Parcel list/detail with role/resource/branch scoping.
- Status transition service with state machine + immutable events.
- COD record creation/collection flow (baseline).

**Acceptance criteria:**
- Invalid transitions rejected.
- Events immutable and complete.
- Customer/operator/admin scoping works.

**Dependencies:** Phase 02, workflow decisions.

---

### Phase 04 â€” Frontend Core (Auth & Role Dashboards)
**Goal:** usable UI for core flows.

**Scope:**
- App layout, navigation, auth pages.
- TanStack Query API client, auth state handling.
- Customer dashboard/parcels/tracking views.
- Operator branch parcel management UI.
- Admin users/branches/parcels basic management UI.
- Forms with RHF + Zod; loading/error states.

**Acceptance criteria:**
- Role-based navigation works.
- Core parcel flows operable from UI.
- Responsive baseline.

**Dependencies:** Phases 02-03 APIs.

---

### Phase 05 â€” SSLCommerz Payments
**Goal:** safe prepaid payment flow.

**Scope:**
- Payment schema/service/module.
- Initiation endpoint (server-computed amount).
- SSLCommerz sandbox session creation.
- IPN endpoint + Order Validation API verification.
- Success/fail/cancel handlers (non-authoritative redirects).
- Idempotent state updates + audit/events.
- Frontend payment initiation/result pages.

**Acceptance criteria:**
- Sandbox payment success/fail/cancel flows work.
- Duplicate IPN does not double-settle.
- Amount tampering is impossible.

**Dependencies:** Phase 03 parcel/payment eligibility rules; SSLCommerz sandbox creds.

---

### Phase 06 â€” Reporting, Hardening & Release Prep
**Goal:** operational visibility and production readiness.

**Scope:**
- Dashboard metrics and Recharts reports.
- Audit log UI/API.
- Rate limiting, security headers, logging review.
- Reconciliation tools (admin revalidate).
- Index/transaction review, performance pass.
- Test coverage for critical services.
- Deployment docs/runbooks.

**Acceptance criteria:**
- Key reports available.
- Security checklist passes.
- Typecheck/lint/tests pass.
- Staging deployment verified.

**Dependencies:** Phases 02-05.

---

### Phase 07 - Full Client-Server Integration
**Goal:** make the existing Next.js frontend and Express backend operate as one consistent, secure, role-based courier management application without rebuilding working modules.

**Scope:**
- End-to-end frontend-backend API integration across existing customer, operator, and admin workflows.
- Customer: registration/login/session UX, dashboard, booking, branch selection, server-calculated pricing display, parcel list/detail, tracking, cancellation (eligible only), payment initiation/result visibility, and profile access/update where supported.
- Operator: dashboard, assigned-branch context, branch-scoped parcel list/detail, receive/transfer/destination-receive/out-for-delivery/fail/retry/deliver actions, COD collection, and profile.
- Admin: dashboard, staff/user management, operator branch assignment/activation, branch management, parcel management, reports (summary/parcels/COD/payments), audit-log list/detail, and profile.
- SSLCommerz frontend integration with existing secure backend flow (initiate via backend, redirect to server-provided gateway URL, backend-owned status/result). Preserve server-side Order Validation API verification, idempotency, amount/currency/tran_id validation, and separation of COD vs prepaid.
- API contract consistency checks/fixes (paths, methods, request/response shapes, errors, pagination/filter params) only where actual mismatches exist; no invented endpoints.
- UI/UX completion for integration states: loading, empty, validation, permission/unauthorized, server error, pending/disabled actions, stale-data refresh after mutations, responsive desktop/tablet/mobile behavior.
- Integration/regression verification and security/privacy verification for auth/RBAC, ownership, branch isolation, public tracking sanitization, and payment safety.

**Deliverables:**
- Updated roadmap (this Phase 07 entry) and any minimal doc notes required by actual contract/behavior fixes.
- Frontend integration fixes in existing pages/components/services/types/schemas.
- Backend integration fixes in existing routes/controllers/services/validation/serialization only where required.
- Automated verification evidence (tests/typecheck/lint/build) and manual verification checklist/results for environment-dependent flows.

**Acceptance criteria (testable):**
- Roadmap contains this Phase 07 entry with explicit scope, dependencies, exclusions, and acceptance criteria; Phase 00-06 unchanged except necessary cross-references; no Phase 08-11 invented/modified.
- Automated frontend checks pass: unit/component/workflow tests that exist for touched flows, TypeScript typecheck, ESLint, production build.
- Automated backend checks pass: unit/route/API integration/regression tests relevant to touched modules, TypeScript typecheck, ESLint, production build.
- Customer workflow (automated/manual as applicable): can register/login, see role-correct dashboard redirect, load active branches, get server-calculated quote, create booking, view own parcel list/detail, track by tracking ID, cancel only eligible parcel, initiate prepaid payment for eligible parcel, and view backend-polled payment status/result states (success/fail/cancel/pending) without trusting frontend callback data.
- Operator workflow (automated/manual as applicable): can login, see assigned-branch dashboard/context, view only branch-scoped parcels, perform only valid state transitions for assigned branch, record delivery failure/retry, complete delivery, and record COD collection; backend rejects invalid transitions and cross-branch/unauthorized actions.
- Admin workflow (automated/manual as applicable): can login, view dashboard metrics, manage users/staff/branch assignment/activation, manage branches, view/manage parcels as permitted, view reports (summary/parcels/COD/payments) and audit-log list/detail with working filters/pagination/loading/empty/error states.
- Security/privacy: protected routes enforce auth+role; customer parcel access is owner-only; operator access is server-side branch-scoped (client-supplied branch cannot expand access); admin-only endpoints remain admin-only; public tracking omits private phone/email/street/staff/payment details; no secrets in client; server-side pricing/validation/state machine/idempotency preserved.
- API contract consistency: no frontend call uses an undocumented/nonexistent endpoint; changed contracts are reflected in code and docs; no fake/hardcoded business data used for live workflow outcomes.
- Verification report clearly labels each check as PASS, FAIL, BLOCKED, or NOT TESTED; no unverified claim of replica-set integration, live SSLCommerz sandbox E2E, staging deployment, or production readiness.

**Dependencies:** Phases 02-06 implementation baseline. Phase 06 staging deployment verification remains a separately tracked carryover item and is not silently marked complete by Phase 07. SSLCommerz live sandbox E2E depends on available sandbox credentials/callback-capable environment. Authorized replica-set DB integration tests depend on `mongodb://127.0.0.1:27018/parcelpro_p3g_test?replicaSet=rs0` being reachable.

**Exclusions / non-goals:**
- No Phase 08+ work, no deployment, no commit/push, no destructive git commands.
- No rebuild of working modules, no unrelated redesign/refactor, no unnecessary dependency changes.
- No new auth system, no parcel/pricing/state-machine rule changes except explicitly required bug fixes.
- No trust of frontend payment callbacks; no weakening of SSLCommerz server-side validation/idempotency.
- No invented endpoints or fake success responses.

---
## 3. Milestones

| Milestone | Includes | Exit criteria |
|---|---|---|
| M0 Design approved | Phase 00 | Client approves blueprint/open-question resolutions |
| M1 Foundation ready | Phase 01 | Both apps run; tooling green |
| M2 Secure core ready | Phase 02 | Auth/RBAC/branch isolation working |
| M3 Parcel workflow ready | Phase 03 | Tracking + state machine + events working |
| M4 MVP UI ready | Phase 04 | Role dashboards usable |
| M5 Payments ready | Phase 05 | SSLCommerz sandbox idempotent flow verified |
| M6 Release candidate | Phase 06 | Hardening, reports, tests, docs complete |
| M7 Integration verified | Phase 07 | Frontend+backend workflows integrated; automated checks green; env-dependent checks reported honestly |

---

## 4. Dependencies

### External
- Full client brief and answers to open questions.
- SSLCommerz sandbox store credentials.
- MongoDB instance (replica set recommended).
- Hosting/domain/HTTPS decisions.

### Technical
- Phase 02 depends on foundation and DB.
- Phase 03 depends on auth/users/branches.
- Phase 04 depends on stable APIs.
- Phase 05 depends on parcel model and payment rules.
- Phase 06 depends on all core features.
- Phase 07 depends on stable Phase 02-06 modules/APIs; it may fix integration mismatches but must not redefine business rules.

---

## 5. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Missing/ambiguous brief | Rework, wrong workflow | Phase 00 questions; confirm before coding |
| Same-branch vs inter-branch mismatch | Data model/workflow rework | Confirm before Phase 03 |
| Payment amount/status tampering | Financial/security incident | Server-computed amounts; validation API; idempotency |
| Duplicate IPN callbacks | Double settlement | Unique tran_id, state guards, transactions |
| No Mongo replica set | Transactions unavailable | Use replica set in dev/staging/prod; document fallback risk |
| Operator branch leakage (IDOR) | Data breach | Service-level branch scoping + tests |
| Suspended user still active via token | Unauthorized access | Status check/token invalidation strategy |
| Scope creep | Delays | Phase gating and acceptance criteria |
| Missing SSLCommerz creds | Payment phase blocked | Mock interface early; integrate sandbox when creds ready |

---

## 6. Testing Strategy by Phase

- **Phase 01:** install/build/typecheck/lint smoke tests.
- **Phase 02:** auth/RBAC/branch isolation integration tests.
- **Phase 03:** state machine unit/integration tests; immutability tests.
- **Phase 04:** UI smoke/manual flows; form validation checks.
- **Phase 05:** payment idempotency/validation/mismatch tests (sandbox).
- **Phase 06:** regression + security checklist + performance/index review.
- **Phase 07:** frontend+backend integration/regression tests, contract checks, role/branch/payment security verification, and build/typecheck/lint.

---

## 7. Definition of Done (Global)

- Code follows architecture rules and module boundaries.
- Zod validation on external inputs.
- RBAC/resource/branch checks enforced.
- No secrets in frontend.
- Typecheck/lint/tests run and reported honestly.
- Docs updated for changed behavior.
- Changed files and decisions reported.

---

## 8. Recommended Immediate Next Step

After Phase 00 approval:
1. Resolve critical open questions (booking owner, same-branch meaning, COD/prepaid rules, payment eligibility).
2. Start **Phase 01 â€” Project Foundation & Repo Bootstrap**.
3. Prepare SSLCommerz sandbox credentials and MongoDB replica-set-capable environment in parallel.


---

### Phase 08 — Production Readiness & Deployment Preparation
**Goal:** prepare the existing ParcelPro codebase, configuration, and operational documentation for a real staging/production deployment without changing product scope.

**Status:** IMPLEMENTATION COMPLETE — EXTERNAL DEPLOYMENT/VERIFICATION PENDING (no staging/production deployment or external live-verification claims).

**Phase 07 status preservation (required):** Phase 07 remains IMPLEMENTATION COMPLETE — EXTERNAL VERIFICATION PENDING. Phase 06 “Staging deployment verified” remains an unverified carryover. Do not mark MongoDB replica-set integration, live SSLCommerz sandbox E2E, staging deployment/smoke, or production verification as passed without fresh evidence from the real environment.

**Scope:**
- Production environment audit: validate required env vars, reject placeholder/insecure production secrets, enforce explicit CORS origins, enforce HTTPS cookie settings in production, keep CSRF/origin protections, and fail safely when SSLCommerz config is incomplete.
- Backend production readiness: confirm Express/Helmet/CORS/body limits/rate limits/error handling, safe logging (no secrets/tokens/cookies/passwords/payment secrets), health/readiness separation, DB connection/transaction readiness behavior, graceful shutdown, and safe API responses.
- Frontend production readiness: explicit production NEXT_PUBLIC_API_BASE_URL configuration (no silent localhost fallback in production builds), no server secrets in client env, session/protected-route/error/payment-result behavior, and production build verification.
- Database/data safety: document replica-set/transaction requirement, index/uniqueness expectations, ObjectId validation, startup/ready checks, and backup/restore/recovery procedures (documentation only; no destructive DB actions).
- Payment release readiness: document SSLCommerz sandbox-vs-production config, callback/IPN URLs, server-side validation/idempotency/amount-currency verification, reconciliation, and safe failure behavior.
- Deployment preparation (provider-neutral, evidence-based): frontend/backend deployment runbooks, env/HTTPS/domain/CORS/Mongo/SSLCommerz setup, health checks, deployment order, rollback, and post-deployment smoke tests. No actual deployment.

**Deliverables:**
- Roadmap Phase 08 entry (this section) with evidence-based status.
- Confirmed production-readiness fixes (small, scoped): env validation hardening, CORS allowlist handling for multiple explicit origins, production-safe API base URL requirement, request-log query redaction, graceful-shutdown timeout/exception handlers.
- Updated safe env examples: server/.env.example, client/.env.example.
- Operational docs: docs/deployment-guide.md, docs/production-environment.md, docs/database-operations.md, docs/payment-release.md, docs/release-checklist.md, docs/rollback-runbook.md.
- Verification evidence: frontend/server typecheck, lint, tests, builds; production-env validation checks; health/readiness behavior; client bundle secret/localhost scan.

**Dependencies:**
- Phases 00-07 artifacts and existing codebase.
- Real staging/production infrastructure, HTTPS domains, MongoDB replica set, SSLCommerz credentials/callback reachability, and authorized operators for external verification/deployment.

**Exclusions / non-goals:**
- No new product features, no redesign, no Phase 09+.
- No actual deployment, no commit/push, no destructive git commands.
- No .env/secret value inspection or modification.
- No real payment initiation, no production data/tests, no fake credentials.
- No Docker/containerization introduced (not already part of project; see deployment guide).
- No claim of staging/production/SSLCommerz sandbox live/Mongo replica-set integration verification without evidence.

**Testable acceptance criteria:**
- Phase 08 section exists with goal/scope/deliverables/dependencies/exclusions/acceptance criteria/external prerequisites/completion criteria; Phase 00-07 history preserved.
- Server startup validation fails for missing/invalid critical production config (e.g. placeholder JWT secret, COOKIE_SECURE=false in production, missing SSLCommerz config in production, missing explicit frontend payment result URL, wildcard/invalid CORS origin).
- CORS/CSRF/origin protections remain explicit and functional; auth cookies remain httpOnly with production-secure settings.
- /api/v1/health returns liveness OK when process is up; /api/v1/ready returns 503 when DB is unavailable and 200 only when DB is connected.
- Frontend production build requires explicit NEXT_PUBLIC_API_BASE_URL (no silent localhost fallback in production build/runtime path).
- Automated checks pass: client tests/typecheck/lint/build; server tests/typecheck/lint/build (or pre-existing failures reported with evidence).
- Docs provide usable env, deployment, DB backup/restore, payment release, release checklist, rollback, and post-deploy smoke procedures.
- Report clearly separates implementation-complete items from external prerequisites/pending verification.

**External prerequisites (must be completed by authorized humans/environments):**
- Provision HTTPS staging/production domains and reverse proxy/load balancer (TRUST_PROXY as needed).
- Provision MongoDB replica-set deployment and credentials; confirm transaction support.
- Provide real SSLCommerz sandbox/production credentials and publicly reachable HTTPS callback/IPN endpoints.
- Provide production secrets (JWT, SMTP as needed, DB URI, allowed origins) via secure secret management.
- Run authorized replica-set integration tests against mongodb://127.0.0.1:27018/parcelpro_p3g_test?replicaSet=rs0 (or approved staging equivalent) when available.
- Execute live SSLCommerz sandbox E2E, staging deploy/smoke, and production deploy/smoke.

**Completion criteria:** Phase 08 is implementation-complete only when code/config/docs/checks above are complete and reported honestly; deployment/live external verifications remain pending until executed with evidence.
