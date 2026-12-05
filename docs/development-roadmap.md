# ParcelPro — Development Roadmap

**Project:** ParcelPro | **Client:** Bangla Express Courier Ltd.  
**Phase:** 00 — Business Analysis & System Design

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

### Phase 00 — Business Analysis & System Design (Current)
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

### Phase 01 — Project Foundation & Repo Bootstrap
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

### Phase 02 — Backend Core (Auth, Users, Branches)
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

### Phase 03 — Parcel Domain & Workflow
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

### Phase 04 — Frontend Core (Auth & Role Dashboards)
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

### Phase 05 — SSLCommerz Payments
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

### Phase 06 — Reporting, Hardening & Release Prep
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
2. Start **Phase 01 — Project Foundation & Repo Bootstrap**.
3. Prepare SSLCommerz sandbox credentials and MongoDB replica-set-capable environment in parallel.
