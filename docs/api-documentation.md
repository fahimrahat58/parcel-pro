# ParcelPro — API Documentation (Proposed)

**Project:** ParcelPro | **Client:** Bangla Express Courier Ltd.  
**Phase:** 00 — Business Analysis & System Design

> Proposed REST API for the backend (`/api/v1`). Exact request/response schemas will be defined with Zod and Swagger during implementation. All protected endpoints require `Authorization: Bearer <access_token>` unless noted.

---

## 1. Conventions

- Base URL: `/api/v1`
- Content type: `application/json`
- Auth: JWT Bearer token
- Pagination: `page`, `limit`, `sort`, `order`
- Filtering: resource-specific query params
- Success response (example): `{ "success": true, "data": ..., "message": "...", "meta": { ... } }`
- Error response (example): `{ "success": false, "error": { "code": "...", "message": "...", "details": [...] } }`

### Common status codes
- `200` OK, `201` Created, `400` Validation error, `401` Unauthorized, `403` Forbidden, `404` Not found, `409` Conflict, `429` Rate limited, `500` Internal error.

---

## 2. Auth

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| POST | `/auth/register` | No | visitor | Register customer account. |
| POST | `/auth/login` | No | visitor | Login and receive access token. |
| POST | `/auth/logout` | Yes | all authenticated | Logout (revoke refresh token if implemented). |
| POST | `/auth/refresh` | Token/cookie | all authenticated | Refresh access token. **[SHOULD-HAVE / TBD]** |
| GET | `/auth/me` | Yes | customer/operator/admin | Get current user profile/session. |
| POST | `/auth/change-password` | Yes | all authenticated | Change own password. |
| POST | `/auth/forgot-password` | No | visitor | Request password reset. **[OPEN QUESTION]** |
| POST | `/auth/reset-password` | No | visitor | Reset password with token. **[OPEN QUESTION]** |

**Request notes:**
- `register`: name, email/phone, password (+ confirm). **[fields TBD]**
- `login`: identifier (email/phone) + password.

---

## 3. Users (Admin / Profile)

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| GET | `/users/me` | Yes | customer/operator/admin | Get own profile. |
| PATCH | `/users/me` | Yes | customer/operator/admin | Update own profile (limited fields). |
| GET | `/users` | Yes | admin | List users (filters: role, status, branch, search). |
| POST | `/users` | Yes | admin | Create operator/admin user. |
| GET | `/users/:id` | Yes | admin | Get user details. |
| PATCH | `/users/:id` | Yes | admin | Update user (role/branch/status allowed by rules). |
| PATCH | `/users/:id/status` | Yes | admin | Suspend/activate user. |
| PATCH | `/users/:id/branch` | Yes | admin | Assign/change operator branch. |

---

## 4. Branches

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| GET | `/branches` | Optional/Yes | public limited or admin/operator | List branches. Public view may expose limited fields. **[TBD]** |
| POST | `/branches` | Yes | admin | Create branch. |
| GET | `/branches/:id` | Yes | admin/operator (own branch) | Get branch details. |
| PATCH | `/branches/:id` | Yes | admin | Update branch. |
| PATCH | `/branches/:id/status` | Yes | admin | Activate/deactivate branch. |

---

## 5. Parcels

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| POST | `/parcels` | Yes | customer (self), operator (branch counter), admin | Create parcel booking. Server computes charges/tracking ID. |
| GET | `/parcels` | Yes | customer (own), operator (branch), admin (all) | List parcels with filters. |
| GET | `/parcels/:id` | Yes | customer (own), operator (branch), admin | Get parcel detail. |
| PATCH | `/parcels/:id` | Yes | admin (limited), operator (limited branch fields) | Update allowed parcel fields before dispatch. **[TBD]** |
| POST | `/parcels/:id/cancel` | Yes | customer (own, rule-bound), operator (branch), admin | Cancel parcel with reason. |
| GET | `/parcels/track/:trackingId` | No | visitor | Public tracking timeline (sanitized). |
| GET | `/parcels/:id/events` | Yes | customer (own), operator (branch), admin | Full parcel event timeline. |
| POST | `/parcels/:id/status` | Yes | operator (branch), admin | Transition parcel status (state machine enforced). |
| POST | `/parcels/:id/assign` | Yes | operator/admin | Assign rider/courier metadata if used. **[SHOULD-HAVE]** |

**Status transition request (example):**
```json
{
  "toStatus": "OUT_FOR_DELIVERY",
  "note": "Assigned to rider A",
  "metadata": { "riderName": "A" }
}
```

**List filters (examples):** `status`, `paymentStatus`, `codStatus`, `branchId` (admin), `fromDate`, `toDate`, `search` (trackingId/phone).

---

## 6. COD

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| GET | `/cod/records` | Yes | operator (branch), admin | List COD records. |
| GET | `/cod/records/:parcelId` | Yes | operator (branch), admin | Get COD record for parcel. |
| POST | `/parcels/:id/cod/collect` | Yes | operator (branch), admin | Record COD collection on/after delivery per rules. |
| PATCH | `/cod/records/:id/settle` | Yes | admin | Mark COD settled (if settlement tracked). **[OPEN QUESTION]** |

---

## 7. Payments (SSLCommerz)

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| POST | `/payments/sslcommerz/initiate` | Yes | customer (own parcel) | Create payment attempt and return gateway redirect URL. |
| POST | `/payments/sslcommerz/ipn` | No (gateway callback) | SSLCommerz server | IPN receiver; idempotent; validates via Validation API. |
| POST | `/payments/sslcommerz/success` | No (gateway redirect) | browser redirect | Record redirect metadata; redirect to frontend result page; not authoritative. |
| POST | `/payments/sslcommerz/fail` | No | browser redirect | Non-authoritative fail redirect handler. |
| POST | `/payments/sslcommerz/cancel` | No | browser redirect | Non-authoritative cancel redirect handler. |
| GET | `/payments` | Yes | customer (own), admin (all) | List payments. |
| GET | `/payments/:id` | Yes | customer (own), admin | Payment detail. |
| GET | `/payments/by-tran/:tranId` | Yes | customer (own), admin | Lookup by tran_id (used by frontend result page). |
| POST | `/payments/:id/revalidate` | Yes | admin | Manual revalidation/reconciliation action. **[SHOULD-HAVE]** |

**Initiate request (example):**
```json
{
  "parcelId": "<parcelId>"
}
```
**Initiate response (example):**
```json
{
  "success": true,
  "data": {
    "paymentId": "...",
    "tranId": "...",
    "gatewayUrl": "https://sandbox.sslcommerz.com/...",
    "status": "PENDING"
  }
}
```

---

## 8. Reports / Dashboard

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| GET | `/reports/summary` | Yes | admin; operator (branch-scoped) | Dashboard summary cards. |
| GET | `/reports/parcels` | Yes | admin; operator (branch-scoped) | Parcel volume/status metrics by date range. |
| GET | `/reports/cod` | Yes | admin; operator (branch-scoped) | COD collected/pending metrics. |
| GET | `/reports/payments` | Yes | admin | Payment/reconciliation metrics. |
| GET | `/reports/export` | Yes | admin | CSV/PDF export. **[SHOULD-HAVE]** |

---

## 9. Audit Logs

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| GET | `/audit-logs` | Yes | admin | List audit logs (filters: action, entity, actor, date). |
| GET | `/audit-logs/:id` | Yes | admin | Audit log detail. |

---

## 10. Health / Meta

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| GET | `/health` | No | public | Liveness/health check. |
| GET | `/ready` | No | public | Readiness (DB connectivity). |
| GET | `/docs` | No (or protected in prod) | dev/admin | Swagger UI. |

---

## 11. Authorization Notes (Global)

- All list/detail endpoints must apply resource scoping in service layer:
  - customer: `customerId == currentUser.id`
  - operator: `branchId == currentUser.branchId`
  - admin: no branch restriction
- Public tracking endpoint returns sanitized data only.
- IPN/success/fail/cancel endpoints must not require user JWT (gateway/browser callbacks) but must be verified/safe.
- Admin-only actions: user management, branch management, reconciliation, audit logs, global reports.

---

## 12. Validation & Error Codes (Proposed)

| Code | Meaning |
|---|---|
| `VALIDATION_ERROR` | Zod/request validation failed |
| `AUTH_UNAUTHORIZED` | Missing/invalid token |
| `AUTH_FORBIDDEN` | Role/resource/branch denied |
| `RESOURCE_NOT_FOUND` | Entity not found |
| `PARCEL_INVALID_TRANSITION` | State machine violation |
| `PAYMENT_NOT_ELIGIBLE` | Parcel cannot be paid |
| `PAYMENT_AMOUNT_MISMATCH` | Gateway amount mismatch |
| `PAYMENT_ALREADY_PROCESSED` | Duplicate/idempotent replay |
| `CONFLICT` | Duplicate unique field / conflicting state |

---

## 13. Open API/Implementation Notes

- Use Swagger/OpenAPI annotations or schema generation from Zod where practical.
- Document all enums (roles, parcel statuses, payment statuses).
- Include examples for payment initiation/IPN payload handling (internal docs).
- Add idempotency-key header support for initiation if adopted. **[ASSUMPTION]**
