# ParcelPro — Security Design

**Project:** ParcelPro | **Client:** Bangla Express Courier Ltd.  
**Phase:** 00 — Business Analysis & System Design

> Security is mandatory for auth, RBAC, branch isolation, payment verification, and PII handling. This document defines baseline controls; implementation must follow these rules.

---

## 1. Security Principles

- **Backend is the authority:** all access control and business validation enforced server-side.
- **Least privilege:** users get minimum permissions required for role.
- **Defense in depth:** validation, authZ, rate limits, logging, secure config.
- **Never trust client input:** including payment status, amounts, roles, branch IDs.
- **Auditability:** security-sensitive actions are logged.

---

## 2. Authentication Strategy

### 2.1 Mechanism
- JWT-based authentication (access token). **[ASSUMPTION]**
- Access token issued by backend after credential verification.
- Passwords hashed with a strong adaptive hash (bcrypt/argon2). **[Implementation choice: argon2 preferred or bcrypt with safe cost]**
- Refresh token strategy: **[OPEN QUESTION]**. If used, store refresh token server-side (hashed) for revocation.

### 2.2 Authentication flows
- **Register (customer):** validate input, normalize email/phone, hash password, create user with role `customer`, status `active`.
- **Login:** validate credentials; reject suspended/inactive users; issue token.
- **Logout:** client discards token; if refresh tokens used, revoke server-side.
- **Password reset:** **[OPEN QUESTION]** (not in brief). If implemented, use time-limited one-time tokens.

### 2.3 Token rules
- Short-lived access token (e.g., 15m–1h). **[TBD]**
- Signed with strong secret from env (`JWT_ACCESS_SECRET`).
- Claims: `sub` (userId), `role`, `branchId` (for operator, optional but server should re-check DB for critical actions), token version (optional).
- Do not include sensitive PII in token.
- Validate signature, expiry, issuer/audience (if configured).

### 2.4 Account suspension
- `status=suspended` blocks login.
- For already-issued tokens, enforce suspension by:
  - checking user status on each protected request (DB lookup/cache strategy), or
  - token version/invalidation mechanism. **[DECISION NEEDED]**
- Suspended users cannot access protected endpoints or perform state-changing actions.

---

## 3. Authorization Strategy

### 3.1 RBAC
Roles: `visitor`, `customer`, `operator`, `admin`.

- **Visitor:** public endpoints only.
- **Customer:** own resources only.
- **Operator:** branch-scoped operational endpoints.
- **Admin:** global administrative endpoints.

RBAC is enforced by middleware + service-level checks.

### 3.2 Resource-level authorization
- Parcel detail/payment history: customer must own the parcel (`parcel.customerId === user.id`).
- Operators/admins access by branch/global rules.
- Prevent IDOR by never using client-supplied userId for ownership decisions (except admin-managed endpoints).

### 3.3 Branch isolation (Operators)
- Operator must have `branchId`.
- All operator parcel queries/mutations scoped by `currentBranchId/originBranchId` as defined.
- Operator cannot:
  - view other branches’ parcels
  - change status for other branches
  - record COD for other branches
  - access admin user/branch management
- Admin may act across branches but actions are audited.

### 3.4 Authorization matrix (summary)

| Resource/Action | Customer | Operator | Admin |
|---|---|---|---|
| Own profile | R/U (self) | R/U (self) | R/U |
| User management | No | No | Yes |
| Branch management | No | No | Yes |
| Create booking | Own (if enabled) | Own branch counter | Yes |
| View parcels | Own | Branch only | All |
| Update parcel status | No (except cancel request per rule) | Branch only, allowed transitions | All |
| Payments initiate | Own parcel | No (unless counter flow defined) | Maybe (confirm) |
| Payment admin/reconcile | No | No | Yes |
| Reports/audit | No | Branch-limited (if allowed) | Yes |

---

## 4. Input Validation & API Security

- Zod validation for params, query, body on every external request.
- Reject malformed payloads with consistent 400 errors.
- Enforce size limits on JSON bodies and uploads (if uploads added later).
- Use Mongo-safe query handling; avoid building raw queries from untrusted objects.
- Sanitize/normalize identifiers (email/phone/tracking ID).
- CORS allowlist for frontend origin(s) only.
- Security headers (Helmet) on backend.
- HTTPS required in production.

---

## 5. Payment Security

- SSLCommerz credentials only in backend env vars.
- Never expose store password/session secrets to frontend.
- Server computes payable amount; client amount ignored.
- Verify IPN/redirect outcomes via SSLCommerz Order Validation API.
- Match `tran_id`, `val_id`, amount, currency, merchant/store before marking paid.
- Idempotent payment handlers to prevent double-settlement.
- Log/audit payment state changes with sanitized payloads.
- Restrict admin reconciliation actions to admin role and audit them.

---

## 6. Rate Limiting & Abuse Protection

Apply rate limits (IP + user where appropriate):
- Login/register/password endpoints: strict.
- Public tracking lookup: strict to prevent enumeration/scraping.
- Payment initiation: moderate/strict per user.
- IPN endpoint: protect against flood but allow legitimate gateway retries (consider allowlist/verification strategy).

Additional controls:
- Account lockout/backoff on repeated failed logins. **[SHOULD-HAVE]**
- Generic auth error messages (do not reveal whether user exists).

---

## 7. Data Protection & Privacy

- Minimize PII in logs and error messages.
- Do not return password hashes or secrets.
- Public tracking response must exclude sensitive customer/receiver contact details unless policy allows. **[OPEN QUESTION]**
- Encrypt transport (TLS). At-rest encryption depends on MongoDB deployment.
- Define retention for audit/payment logs and PII. **[OPEN QUESTION]**

---

## 8. Audit Logging

Audit log required for:
- login failures/suspicious auth events (as appropriate)
- user role/status/branch assignment changes
- parcel status transitions (also in parcel events)
- COD collection/settlement actions
- payment initiation, validation, success/failure, reconciliation
- admin overrides

Audit record fields: actor, action, entity, entityId, branch, timestamp, metadata (sanitized), IP/user-agent where available.

---

## 9. Frontend Security Considerations

- No secrets in frontend env beyond public config (API base URL, public keys if ever needed).
- Store auth tokens using safest practical method for chosen architecture. **[DECISION NEEDED: httpOnly cookie vs memory/localStorage tradeoff]**
- Protect routes by role in UI (UX only); backend remains authoritative.
- Avoid rendering untrusted HTML.
- Handle 401/403 globally (logout/refresh/denied UX).

---

## 10. Operational Security

- Separate sandbox/production credentials.
- Rotate JWT/SSLCommerz secrets when needed.
- Dependency updates and vulnerability scanning. **[SHOULD-HAVE]**
- Backups and restore testing for MongoDB. **[SHOULD-HAVE]**
- Principle of least privilege for DB user.

---

## 11. Security Testing Checklist (Future Phases)

- IDOR tests (customer vs other customer parcel/payment).
- Branch isolation tests (operator cross-branch access).
- Role escalation tests.
- JWT tampering/expiry/suspended-user tests.
- Zod validation bypass attempts.
- Payment amount tampering and fake IPN tests.
- Duplicate IPN/idempotency tests.
- Rate limit tests for auth/tracking/payment.
- Audit/event immutability tests.
