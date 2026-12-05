# ParcelPro — Database Design (MongoDB / Mongoose)

**Project:** ParcelPro | **Client:** Bangla Express Courier Ltd.  
**Phase:** 00 — Business Analysis & System Design

> **Note:** Field lists are a design baseline. Exact optional/required fields depend on confirmed business rules (booking fields, pricing, COD). All sensitive fields must be protected at API/service level.

---

## 1. Design Principles

- MongoDB accessed only by backend (Mongoose).
- Every collection uses timestamps (`createdAt`, `updatedAt`) unless immutable/event-only.
- Use ObjectId references for relations; denormalize small display fields only when justified (and document).
- Immutable collections: `parcel_events` (and optionally `audit_logs`) are append-only.
- Unique constraints for business identifiers (tracking ID, tran_id, gateway IDs).
- Indexes designed for auth, tracking, branch-scoped lists, dashboards, and reconciliation.
- Use transactions for multi-document state changes where atomicity matters (requires replica set).

---

## 2. Collections Overview

| Collection | Purpose | Mutability |
|---|---|---|
| `users` | All user accounts (customer/operator/admin) | Mutable (controlled fields) |
| `branches` | Branch locations/offices | Mutable |
| `parcels` | Parcel/shipment records | Mutable (limited fields); status via service |
| `parcel_events` | Immutable parcel timeline/status history | **Append-only** |
| `payments` | SSLCommerz payment attempts and results | Mutable (state machine, idempotent) |
| `cod_records` | COD due/collection/settlement records | Mutable (controlled) |
| `audit_logs` | Security/business audit trail | Append-only (recommended) |
| `idempotency_keys` (optional) | Request idempotency for sensitive POSTs | Mutable/TTL |

> **[ASSUMPTION]** Single `users` collection with `role` discriminator is simplest for RBAC. Separate profile collections can be added later if needed.

---

## 3. Collection Schemas (Proposed)

### 3.1 `users`

| Field | Type | Required | Notes |
|---|---|---|---|
| `_id` | ObjectId | yes | PK |
| `name` | String | yes | Trimmed |
| `email` | String | conditional | Unique sparse; lowercase. **[OPEN QUESTION: required?]** |
| `phone` | String | conditional | Unique sparse; normalized BD format. **[OPEN QUESTION]** |
| `passwordHash` | String | yes | bcrypt/argon2 hash; never return |
| `role` | String enum | yes | `customer`, `operator`, `admin` (visitor is not stored) |
| `branchId` | ObjectId ref `branches` | operator only | Required for operators; null otherwise |
| `status` | String enum | yes | `active`, `suspended` (default `active`) |
| `isEmailVerified` | Boolean | no | Default false |
| `isPhoneVerified` | Boolean | no | Default false |
| `lastLoginAt` | Date | no | |
| `passwordChangedAt` | Date | no | For token invalidation strategy |
| `createdBy` | ObjectId ref `users` | no | Admin-created accounts |
| `createdAt/updatedAt` | Date | yes | Timestamps |

**Indexes:**
- `{ email: 1 }` unique, sparse.
- `{ phone: 1 }` unique, sparse.
- `{ role: 1, status: 1 }`.
- `{ branchId: 1, role: 1 }` (operator branch queries).

**Integrity rules:**
- `role=operator` => `branchId` required and branch must exist/active.
- `role=customer/admin` => `branchId` must be null/absent.
- Cannot suspend/delete the last active admin. **[ASSUMPTION]**

### 3.2 `branches`

| Field | Type | Required | Notes |
|---|---|---|---|
| `_id` | ObjectId | yes | PK |
| `name` | String | yes | |
| `code` | String | yes | Unique short code (e.g., `DHK-MIR-01`) |
| `address` | Object/String | yes | Structured address **[TBD]** |
| `district` | String | no | For filtering |
| `area` | String | no | |
| `phone` | String | no | |
| `isActive` | Boolean | yes | Default true |
| `createdAt/updatedAt` | Date | yes | |

**Indexes:**
- `{ code: 1 }` unique.
- `{ isActive: 1, district: 1 }`.

### 3.3 `parcels`

| Field | Type | Required | Notes |
|---|---|---|---|
| `_id` | ObjectId | yes | PK |
| `trackingId` | String | yes | Unique public tracking identifier |
| `customerId` | ObjectId ref `users` | no | Null for counter/walk-in if allowed **[OPEN QUESTION]** |
| `createdByUserId` | ObjectId ref `users` | yes | Customer or operator who created |
| `originBranchId` | ObjectId ref `branches` | yes | Branch responsible (same-branch rule) |
| `destinationBranchId` | ObjectId ref `branches` | no | For future transfer; same as origin in same-branch MVP **[ASSUMPTION]** |
| `currentBranchId` | ObjectId ref `branches` | yes | For branch scoping; same as origin in same-branch MVP |
| `sender` | Object | yes | `{ name, phone, address }` |
| `receiver` | Object | yes | `{ name, phone, address }` |
| `parcelType` | String | no | **[TBD]** |
| `weightKg` | Number | no | **[TBD]** |
| `serviceType` | String | no | **[TBD]** |
| `deliveryCharge` | Number | yes | Server-calculated; minor units or decimal policy defined |
| `codAmount` | Number | yes | 0 if none |
| `totalCollectableAmount` | Number | yes | Derived by server (rule-dependent) |
| `paymentType` | String enum | yes | `prepaid`, `cod` (or combined) **[OPEN QUESTION]** |
| `paymentStatus` | String enum | yes | `unpaid`, `pending`, `paid`, `failed`, `refunded` (if needed) |
| `codStatus` | String enum | yes | `not_applicable`, `pending`, `collected`, `settled` **[TBD]** |
| `status` | String enum | yes | Parcel workflow status (see parcel-workflow) |
| `deliveryAttemptCount` | Number | yes | Default 0 |
| `lastDeliveryAttemptAt` | Date | no | |
| `deliveredAt` | Date | no | |
| `cancelledAt` | Date | no | |
| `cancelReason` | String | no | |
| `notes` | String | no | Internal notes (non-event) |
| `createdAt/updatedAt` | Date | yes | |

**Indexes:**
- `{ trackingId: 1 }` unique.
- `{ customerId: 1, createdAt: -1 }`.
- `{ originBranchId: 1, status: 1, createdAt: -1 }`.
- `{ currentBranchId: 1, status: 1, createdAt: -1 }`.
- `{ status: 1, createdAt: -1 }`.
- `{ paymentStatus: 1, createdAt: -1 }`.
- `{ codStatus: 1, currentBranchId: 1 }`.
- `{ createdAt: -1 }` for admin lists.

**Integrity rules:**
- `trackingId` immutable after creation.
- `deliveryCharge/codAmount/totalCollectableAmount` set/changed only by server service logic.
- Status changes only via workflow service that also writes `parcel_events`.
- `customerId`-linked parcel access requires ownership match.

### 3.4 `parcel_events` (Immutable)

| Field | Type | Required | Notes |
|---|---|---|---|
| `_id` | ObjectId | yes | PK |
| `parcelId` | ObjectId ref `parcels` | yes | |
| `trackingId` | String | yes | Denormalized for fast public timeline lookup |
| `type` | String enum | yes | `created`, `status_changed`, `payment_updated`, `cod_collected`, `note`, etc. |
| `fromStatus` | String | no | |
| `toStatus` | String | no | |
| `note` | String | no | |
| `metadata` | Object | no | Small structured data (e.g., attempt no); no secrets/PII bloat |
| `actorUserId` | ObjectId ref `users` | no | Null for system/gateway |
| `actorRole` | String | no | |
| `branchId` | ObjectId ref `branches` | no | Actor branch context |
| `source` | String enum | yes | `system`, `customer`, `operator`, `admin`, `gateway` |
| `occurredAt` | Date | yes | Business time of event |
| `createdAt` | Date | yes | Insert time (no `updatedAt` needed) |

**Indexes:**
- `{ parcelId: 1, occurredAt: 1 }` (timeline).
- `{ trackingId: 1, occurredAt: 1 }` (public tracking).
- `{ actorUserId: 1, occurredAt: -1 }`.

**Immutability rules:**
- No update or delete API/service methods.
- Mongoose schema: disable versioning updates as needed; service layer exposes only `create`/`find`.
- DB-level enforcement (optional): use a restricted DB role or application discipline; document in security.

### 3.5 `payments`

| Field | Type | Required | Notes |
|---|---|---|---|
| `_id` | ObjectId | yes | PK |
| `parcelId` | ObjectId ref `parcels` | yes | |
| `customerId` | ObjectId ref `users` | no | |
| `provider` | String enum | yes | `sslcommerz` |
| `purpose` | String enum | yes | `parcel_prepaid` (extensible) |
| `status` | String enum | yes | `initiated`, `pending`, `validating`, `paid`, `failed`, `cancelled`, `expired`, `refunded` **[TBD]** |
| `amount` | Number | yes | Server-computed, expected amount |
| `currency` | String | yes | `BDT` |
| `tranId` | String | yes | Unique merchant transaction ID |
| `sessionKey` | String | no | Gateway session id |
| `gatewayTransactionId` | String | no | `val_id`/bank tran id from gateway |
| `gatewayStatus` | String | no | Raw gateway status |
| `validationStatus` | String | no | Result of validation API |
| `idempotencyKey` | String | no | Client/request idempotency |
| `initiatedAt` | Date | yes | |
| `paidAt` | Date | no | |
| `failedAt` | Date | no | |
| `ipnReceivedAt` | Date | no | |
| `lastIpnPayloadHash` | String | no | Duplicate detection aid |
| `ipnHistory` | Array (bounded) | no | Optional small summary entries; full raw payload in audit/log storage policy **[CAUTION: size]** |
| `validationResponse` | Object | no | Sanitized subset |
| `failureReason` | String | no | |
| `createdAt/updatedAt` | Date | yes | |

**Indexes:**
- `{ tranId: 1 }` unique.
- `{ parcelId: 1, createdAt: -1 }`.
- `{ gatewayTransactionId: 1 }` sparse index.
- `{ status: 1, createdAt: -1 }`.
- `{ customerId: 1, createdAt: -1 }`.
- `{ idempotencyKey: 1 }` unique sparse (if used).

**Integrity rules:**
- Amount is immutable after initiation.
- Status transitions are idempotent and validated server-side.
- A `paid` payment requires successful validation (per policy) and amount/currency match.

### 3.6 `cod_records`

| Field | Type | Required | Notes |
|---|---|---|---|
| `_id` | ObjectId | yes | |
| `parcelId` | ObjectId ref `parcels` | yes | Unique per parcel |
| `branchId` | ObjectId ref `branches` | yes | Collection branch |
| `amountDue` | Number | yes | |
| `amountCollected` | Number | yes | Default 0 |
| `status` | String enum | yes | `pending`, `collected`, `partially_collected` (if allowed), `settled`, `waived` **[TBD]** |
| `collectedByUserId` | ObjectId ref `users` | no | |
| `collectedAt` | Date | no | |
| `settledAt` | Date | no | |
| `notes` | String | no | |
| `createdAt/updatedAt` | Date | yes | |

**Indexes:**
- `{ parcelId: 1 }` unique.
- `{ branchId: 1, status: 1, createdAt: -1 }`.
- `{ collectedByUserId: 1, collectedAt: -1 }`.

**Integrity rules:**
- `amountCollected` cannot exceed `amountDue` unless explicitly allowed (default no).
- Collection recorded only when parcel workflow allows (e.g., delivered) **[confirm]**.

### 3.7 `audit_logs` (Recommended, append-only)

| Field | Type | Required | Notes |
|---|---|---|---|
| `_id` | ObjectId | yes | |
| `action` | String | yes | e.g., `USER_SUSPENDED`, `PAYMENT_VALIDATED` |
| `actorUserId` | ObjectId ref `users` | no | |
| `actorRole` | String | no | |
| `entityType` | String | yes | `parcel`, `payment`, `user`, etc. |
| `entityId` | String/ObjectId | yes | |
| `branchId` | ObjectId | no | |
| `summary` | String | yes | Human-readable |
| `metadata` | Object | no | Sanitized |
| `ip` | String | no | |
| `userAgent` | String | no | |
| `createdAt` | Date | yes | |

**Indexes:**
- `{ entityType: 1, entityId: 1, createdAt: -1 }`.
- `{ actorUserId: 1, createdAt: -1 }`.
- `{ action: 1, createdAt: -1 }`.

---

## 4. Relationships

```text
users (operator) --(branchId)--> branches
users (customer) --(customerId)--> parcels
branches --(origin/currentBranchId)--> parcels
parcels --(parcelId)--> parcel_events (1..many)
parcels --(parcelId)--> payments (1..many attempts)
parcels --(parcelId)--> cod_records (1..1 when COD applies)
users --(actorUserId)--> parcel_events / audit_logs
```

- One parcel may have multiple payment attempts; at most one successful settled payment for the same purpose. **[ASSUMPTION]**
- One parcel has many immutable events.

---

## 5. Index Strategy

- **Uniqueness:** `users.email`, `users.phone` (sparse), `branches.code`, `parcels.trackingId`, `payments.tranId`, `cod_records.parcelId`.
- **Access patterns:**
  - Public tracking: `parcel_events` by `trackingId + occurredAt`.
  - Customer list: `parcels` by `customerId + createdAt`.
  - Operator list: `parcels` by `currentBranchId/originBranchId + status + createdAt`.
  - Admin reports: `parcels/payments` by status/date/branch.
  - IPN lookup: `payments` by `tranId` (primary), gateway id secondary.
- **Operational:** avoid unbounded array growth (`ipnHistory` bounded or moved to audit logs).

---

## 6. Data Integrity & Transactions

### Transactions (recommended)
Use MongoDB transactions (replica set) for:
- Creating parcel + initial parcel event.
- Status transition + parcel event + audit log (if separate collection).
- Payment validation success: payment status update + parcel payment/status update + parcel event + audit log.
- COD collection: cod record + parcel cod status/event (+ audit).

### Fallback if no transactions
- Apply idempotent state checks and ordered writes.
- Use compensating actions/logging for partial failures (documented risk). **Not preferred.**

---

## 7. Immutable Event Design

- `parcel_events` are insert-only.
- Events capture: what changed, who did it, when, from/to status, branch context, source.
- Never store secrets, raw gateway credentials, or full card data.
- Corrections are represented as new events (e.g., `correction_note`) — never by mutating history. **[ASSUMPTION]**

---

## 8. Data Lifecycle / Retention

- **[OPEN QUESTION]** Retention period for PII, payment logs, and audit logs.
- Consider TTL only for non-critical transient records (e.g., expired idempotency keys), not for parcel events/payments/audit.

---

## 9. Migration/Versioning Notes

- Use migration scripts for index creation and data backfills.
- Keep schema versioning strategy simple (field additions backward-compatible where possible).
- Avoid breaking enum changes without migration plan.
