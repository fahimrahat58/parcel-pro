# ParcelPro — Requirements

**Project:** ParcelPro (Courier Management Platform)  
**Client:** Bangla Express Courier Ltd.  
**Phase:** 00 — Business Analysis & System Design (no application code)  
**Status:** Draft for client/stakeholder review

> **Source note:** This document is derived from the high-level brief provided in the conversation (business context, roles, tech stack, and architectural rules). The full detailed client brief was referenced but not included in the conversation payload available to this phase. All items marked **[ASSUMPTION]** or **[OPEN QUESTION]** require confirmation before implementation.

---

## 1. Functional Requirements

### 1.1 Public / Visitor
- **FR-PUB-01:** View public marketing/landing information about Bangla Express Courier Ltd. and ParcelPro services.
- **FR-PUB-02:** Track a parcel by tracking ID (public tracking page) with limited, non-sensitive status information.
- **FR-PUB-03:** View service coverage/branch information (if exposed publicly). **[OPEN QUESTION: what branch info is public?]**
- **FR-PUB-04:** Register as a customer (self-service) and log in.
- **FR-PUB-05:** Contact/support entry point (form or displayed channels). **[OPEN QUESTION]**

### 1.2 Customer
- **FR-CUS-01:** Authenticate (login/logout) and manage own profile (name, phone, address as applicable). **[OPEN QUESTION: exact profile fields]**
- **FR-CUS-02:** Create a parcel booking/shipment request with sender/receiver details, pickup/delivery addresses, parcel type/weight/dimensions, service type, and payment preference (COD or prepaid online). **[OPEN QUESTION: full booking field list & pricing rules]**
- **FR-CUS-03:** View own parcels (list, filter, detail) and full tracking timeline (parcel events).
- **FR-CUS-04:** Pay for prepaid parcels via SSLCommerz hosted checkout (sandbox first).
- **FR-CUS-05:** View payment status/history for own parcels.
- **FR-CUS-06:** Cancel a booking only when business rules allow (see Business Rules). 
- **FR-CUS-07:** Receive/see clear status for pending/failed payments and retry payment when allowed. **[ASSUMPTION]**
- **FR-CUS-08:** Download/print parcel receipt or label. **[SHOULD-HAVE / OPEN QUESTION]**

### 1.3 Branch Operator
- **FR-OP-01:** Authenticate and access only operator-scoped features.
- **FR-OP-02:** View and manage parcels associated with their assigned branch (branch-level access enforced).
- **FR-OP-03:** Create/accept parcel bookings at branch counter (on behalf of walk-in/customer). **[ASSUMPTION]**
- **FR-OP-04:** Update parcel status through allowed workflow transitions (pickup, received at branch, out for delivery, delivered, failed delivery, returned, etc.) with mandatory event notes where required.
- **FR-OP-05:** Record COD collection on delivery (amount collected, collector, timestamp) and reconcile COD status.
- **FR-OP-06:** Handle failed delivery attempts and schedule/record retries per rules.
- **FR-OP-07:** View branch-level operational dashboard (today’s parcels, pending deliveries, COD pending/collected). **[SHOULD-HAVE details TBD]**
- **FR-OP-08:** Cannot access other branches’ parcels or admin-only configuration.

### 1.4 Administrator
- **FR-ADM-01:** Authenticate and access admin dashboard.
- **FR-ADM-02:** Manage branches (create/update/activate/deactivate). **[OPEN QUESTION: branch fields]**
- **FR-ADM-03:** Manage users (create operators/admins, assign operator to branch, suspend/activate accounts, reset access as policy allows).
- **FR-ADM-04:** View and manage all parcels across branches (with filters/search).
- **FR-ADM-05:** Configure system settings required for operations (service areas/pricing rules/delivery charges) **[OPEN QUESTION: scope]**.
- **FR-ADM-06:** View reports/analytics: parcel volume, delivery performance, COD collection, revenue/payment summaries (Recharts in frontend).
- **FR-ADM-07:** View payment records, reconcile mismatches, and inspect IPN/validation outcomes (read-only audit view).
- **FR-ADM-08:** View audit logs for sensitive actions (status changes, role changes, payment state changes).

### 1.5 System / Platform
- **FR-SYS-01:** Generate unique human-usable tracking IDs for parcels.
- **FR-SYS-02:** Record immutable parcel events for every state change and key action.
- **FR-SYS-03:** Initiate SSLCommerz hosted checkout for prepaid orders; store payment attempts.
- **FR-SYS-04:** Process SSLCommerz IPN notifications idempotently and validate via Order Validation API before marking payment successful.
- **FR-SYS-05:** Expose REST APIs documented via Swagger/OpenAPI.
- **FR-SYS-06:** Provide health/readiness endpoints for deployment monitoring. **[SHOULD-HAVE]**

---

## 2. Non-Functional Requirements

### 2.1 Security & Privacy
- **NFR-SEC-01:** JWT-based authentication; secrets stored only in backend environment variables.
- **NFR-SEC-02:** RBAC enforced server-side for every protected endpoint; resource-level authorization (customer owns parcel) and branch-level authorization (operator’s branch).
- **NFR-SEC-03:** Account suspension blocks authentication/authorization immediately (or at next token validation) per policy. **[OPEN QUESTION: token revocation strategy]**
- **NFR-SEC-04:** Input validation on every external request (Zod). Reject unknown/invalid fields as policy dictates.
- **NFR-SEC-05:** No direct MongoDB access from frontend; frontend uses backend API only.
- **NFR-SEC-06:** Payment integrity: never trust frontend payment status or amounts; server computes/verifies amounts.
- **NFR-SEC-07:** Rate limiting on auth, tracking, and payment endpoints; brute-force protection.
- **NFR-SEC-08:** Audit logging for security-sensitive and business-critical actions.
- **NFR-SEC-09:** PII protection: minimize data in logs; secure transport (HTTPS in production).

### 2.2 Reliability & Data Integrity
- **NFR-REL-01:** Idempotent payment processing (IPN retries, duplicate callbacks).
- **NFR-REL-02:** Immutable parcel event history (append-only).
- **NFR-REL-03:** MongoDB transactions for multi-document operations that must be atomic (e.g., payment success + parcel/payment state update) where deployment supports transactions.
- **NFR-REL-04:** Unique constraints/indexes for tracking ID, payment transaction identifiers, user identifiers.

### 2.3 Performance & Scalability
- **NFR-PERF-01:** Pagination/filtering for list endpoints.
- **NFR-PERF-02:** Appropriate MongoDB indexes for tracking, branch queries, dashboards, and reports.
- **NFR-PERF-03:** Modular monolith structured to allow future extraction of modules if needed (no premature microservices).

### 2.4 Maintainability & Quality
- **NFR-MAIN-01:** TypeScript strict mode in frontend and backend.
- **NFR-MAIN-02:** Modular backend: each module owns routes, controllers, services, models, interfaces, validations.
- **NFR-MAIN-03:** Centralized error handling and consistent API error response shape.
- **NFR-MAIN-04:** Thin controllers; business logic in services.
- **NFR-MAIN-05:** No unnecessary dependencies/abstractions; no duplicated business logic.
- **NFR-MAIN-06:** Lint/typecheck/tests run in CI-ready scripts; changes must pass relevant checks.

### 2.5 Usability & Accessibility
- **NFR-UX-01:** Responsive UI (mobile-first) for public pages and dashboards.
- **NFR-UX-02:** Clear error/empty/loading states.
- **NFR-UX-03:** Accessible form labels, validation messages, and keyboard navigation via shadcn/ui primitives.

### 2.6 Observability
- **NFR-OBS-01:** Structured application logs (request id, user/role context where safe).
- **NFR-OBS-02:** Payment and webhook processing logs with redaction of secrets.

---

## 3. Must-Have / Should-Have

### Must-Have (MVP for stated business)
- Separate Next.js frontend and Express backend applications.
- JWT auth, RBAC (visitor/customer/operator/admin), resource-level and branch-level authorization.
- Branch management and operator-branch assignment.
- Parcel booking, tracking ID generation, tracking page.
- Parcel workflow with immutable event log.
- Operator parcel handling within branch; admin global view.
- COD amount tracking and delivery-time collection recording.
- SSLCommerz hosted checkout (sandbox), IPN handling, Order Validation API verification.
- Idempotent payment state updates; no trust of frontend payment status/amounts.
- MongoDB indexes/transactions where needed.
- Swagger/OpenAPI, centralized validation/errors.
- Basic dashboards/reports for admin (and operator as required).

### Should-Have (post-MVP / confirm)
- Customer self-service booking end-to-end (if counter-only in MVP, confirm).
- Public pricing calculator / service coverage map.
- Notifications (SMS/email/push) for status/payment updates.
- Parcel label/receipt PDF generation.
- Advanced reporting exports (CSV/PDF), date-range analytics.
- Password reset, OTP verification, email verification.
- Multi-branch transfer workflow (explicitly not stated; see conflicts).
- Refund/chargeback handling workflow for SSLCommerz.
- Soft-delete/data retention policies and admin audit UI.

---

## 4. User Roles

| Role | Description | Access scope |
|---|---|---|
| `visitor` | Unauthenticated public user | Public pages, tracking lookup, registration/login |
| `customer` | Registered end-user | Own profile, own parcels, own payments |
| `operator` | Branch staff | Parcels/operations for assigned branch only; no admin config |
| `admin` | System administrator | Global access to users, branches, parcels, payments, reports, audit |

**Role rules (from brief):**
- RBAC enforced server-side.
- Resource-level authorization required (e.g., customer can only access own parcel).
- Branch-level access required for operators.
- Account suspension must prevent access.

---

## 5. Business Rules (stated / required by architecture)

- **BR-01:** Frontend never connects directly to MongoDB; all data via backend API.
- **BR-02:** All business logic lives in backend services; controllers are thin.
- **BR-03:** Parcel events are immutable (append-only; no edit/delete of historical events).
- **BR-04:** Payment processing is idempotent.
- **BR-05:** Never trust frontend payment status or amounts. Backend computes payable amount and verifies with SSLCommerz validation.
- **BR-06:** Operators can only act on parcels/resources within their assigned branch.
- **BR-07:** Customers can only access their own parcels/payments.
- **BR-08:** Suspended users cannot perform protected actions.
- **BR-09:** Every external request is validated (Zod) before service logic.
- **BR-10:** State transitions must follow the parcel state machine (see `parcel-workflow.md`); invalid transitions are rejected.
- **BR-11:** COD collection is recorded as a financial fact at delivery/collection time; amount collected must be tracked.
- **BR-12:** A parcel/payment status change that affects business state must emit/record an audit/event record.

**[ASSUMPTION] BR-13:** Tracking ID is unique, non-guessable enough for public lookup but treated as public identifier; sensitive parcel details require authorization.  
**[ASSUMPTION] BR-14:** Only one successful payment settles a parcel’s prepaid charge; later duplicates are ignored/reconciled.

---

## 6. Missing Requirements / Gaps

The following are not specified in the available brief and block precise implementation:

1. **Booking model:** who creates bookings (customer only, operator only, both)? Required fields and validation.
2. **Pricing:** how delivery charge is calculated (weight/zones/service type)? fixed table or configurable?
3. **Parcel categories/service types:** regular/express/same-day? size/weight limits?
4. **Geography:** divisions/districts/upazilas coverage, branch service areas.
5. **Same-branch delivery definition:** pickup and delivery within same branch area only? or origin branch = destination branch? (critical for workflow).
6. **Cross-branch flow:** are inter-branch transfers required? (brief mentions “same-branch delivery workflow” but not transfers).
7. **COD rules:** who sets COD amount, max limits, when COD is settled to merchant, partial collection?
8. **Payment scope:** which fees are payable online (delivery charge only, full COD+charge)? refund policy?
9. **Customer accounts:** phone/email required? OTP verification? password reset?
10. **Operator assignment:** one branch per operator or multiple? can admins also act as operators?
11. **Notifications:** SMS/email/push requirements and provider.
12. **Label/receipt:** required format and data.
13. **Reporting metrics:** exact KPIs and date filters.
14. **SLA/time targets:** delivery time promises, retry windows.
15. **Data retention & privacy:** how long to keep PII/payment logs.
16. **Deployment/environment:** hosting target, MongoDB Atlas/local, domain, SSLCommerz merchant credentials ownership.
17. **Concurrency/load:** expected parcel volume, peak usage.
18. **Internationalization:** Bangla/English support.

---

## 7. Questions for the Client

### Business / Operations
1. What is the end-to-end parcel lifecycle you use today (statuses and who performs each step)?
2. Does “same-branch delivery workflow” mean the parcel is both received and delivered by the same branch (no inter-branch transfer)? If not, what is the transfer workflow?
3. Who can create a parcel booking: customers online, operators at counter, or both?
4. What parcel/service types exist and how are delivery charges calculated?
5. What are COD rules (limits, settlement timing, fees, failed COD handling)?
6. Can a customer cancel after booking? Until which status? Who approves?
7. How many delivery attempts are allowed before return/cancel? What is the retry policy?
8. What information should be visible on the public tracking page (privacy boundary)?

### Payments (SSLCommerz)
9. Is online payment used for prepaid delivery charges only, or also for other fees?
10. What happens on payment failure/timeout — can the customer retry? For how long?
11. Are refunds required? If yes, what triggers them and who approves?
12. Do you have sandbox store credentials and the production merchant account process?

### Users & Access
13. What customer registration fields are required (phone, email, NID)? Is OTP verification required?
14. Can an operator belong to more than one branch? Can an operator be reassigned?
15. What does “account suspension” mean operationally (immediate logout, block new bookings, etc.)?

### Admin/Reporting
16. Which reports are required at launch (daily COD, branch performance, delivery success rate, payment reconciliation)?
17. Do you need export (CSV/PDF) or just on-screen charts/tables?

### Delivery/Compliance
18. What are the launch environments (staging/production) and target go-live date?
19. Are there legal/compliance requirements for storing customer/payment data in Bangladesh?

---

## 8. Conflicts / Ambiguities to Resolve (must not be decided silently)

- **C-01: “Same-branch delivery workflow” vs typical hub-and-spoke courier.** The brief states same-branch delivery workflow but also “operating across Bangladesh” with branches; this may conflict with inter-branch transfers. **Decision required.**
- **C-02: Customer booking vs operator booking.** Not specified; affects auth, data model, and UI.
- **C-03: Prepaid vs COD vs both.** Brief mentions both COD collection and online prepaid SSLCommerz; rules for combining them are unclear.
- **C-04: Public tracking data exposure.** Tracking must be useful but must not leak customer PII.
- **C-05: “ParcelPro” tech includes React Hook Form/Zod/TanStack Query/Recharts** but no mention of real-time updates; polling/refresh strategy TBD.
- **C-06: MongoDB transactions** require replica set; deployment choice affects this capability.

---

## 9. Acceptance Criteria for This Phase (Phase 00)

- All 9 design documents exist in `/docs` and cover the required topics.
- Conflicts/missing requirements/questions are explicitly documented.
- No application code written.
- No business rules invented silently; assumptions are labeled.
