# ParcelPro — Parcel Workflow (State Machine)

**Project:** ParcelPro | **Client:** Bangla Express Courier Ltd.  
**Phase:** 00 — Business Analysis & System Design

> **Critical assumption:** The brief states “same-branch delivery workflow”. This document defines a same-branch model as the default and flags cross-branch transfer as an open decision. **Do not implement cross-branch transfer without confirmation.**

---

## 1. Workflow Goals

- Provide a clear, enforceable parcel lifecycle.
- Ensure every status change is authorized, validated, and recorded as an immutable event.
- Support COD collection and failed-delivery retries.
- Prevent invalid or conflicting transitions (including payment-driven conflicts).

---

## 2. Core Entities in Workflow

- **Parcel:** current state (`status`) and operational fields.
- **Parcel Event:** immutable record of each transition/action.
- **Payment:** prepaid payment state (separate from parcel delivery state).
- **COD Record:** COD due/collected state (separate but linked).

---

## 3. Proposed Parcel Statuses

| Status | Meaning |
|---|---|
| `DRAFT` | Optional internal draft (if needed). **[ASSUMPTION: may be unused]** |
| `BOOKED` | Booking created; awaiting drop-off/pickup processing |
| `PICKUP_PENDING` | Pickup requested/scheduled (if pickup is used) **[OPEN QUESTION]** |
| `RECEIVED_AT_BRANCH` | Parcel physically received at origin/handling branch |
| `OUT_FOR_DELIVERY` | Assigned to rider/courier for delivery |
| `DELIVERED` | Delivered to receiver |
| `DELIVERY_FAILED` | Delivery attempt failed (receiver unavailable, address issue, etc.) |
| `RETURNED_TO_BRANCH` | Returned to branch after failed delivery / undeliverable |
| `CANCELLED` | Booking/parcel cancelled per rules |
| `RETURNED_TO_SENDER` | Optional terminal state after return process **[OPEN QUESTION]** |

**Notes:**
- For a pure same-branch counter flow, `PICKUP_PENDING` may not be needed.
- `PAYMENT_PENDING` is modeled as **payment status**, not parcel delivery status, to avoid conflating concerns (recommended). **[ASSUMPTION]**

---

## 4. State Machine (Same-Branch Default)

```text
BOOKED
  -> RECEIVED_AT_BRANCH
  -> OUT_FOR_DELIVERY
  -> DELIVERED                         (terminal for delivery)
  -> DELIVERY_FAILED
      -> RETURNED_TO_BRANCH
          -> OUT_FOR_DELIVERY          (retry)
          -> RETURNED_TO_SENDER        (terminal, if used)
          -> CANCELLED                 (only if business allows)
  -> CANCELLED                         (pre-dispatch only, per rules)

PICKUP_PENDING (optional)
  -> RECEIVED_AT_BRANCH
  -> CANCELLED
```

### Allowed transitions (baseline)

| From | To | Allowed roles | Preconditions |
|---|---|---|---|
| (new) | `BOOKED` | customer, operator, admin | Valid booking data; server computes charges; initial event created |
| `BOOKED` | `RECEIVED_AT_BRANCH` | operator (same branch), admin | Parcel belongs to branch; physical receipt confirmed |
| `BOOKED` | `CANCELLED` | customer (owner, limited), operator/admin | Before dispatch/receipt per policy; reason required |
| `PICKUP_PENDING` | `RECEIVED_AT_BRANCH` | operator, admin | If pickup flow used |
| `PICKUP_PENDING` | `CANCELLED` | customer/operator/admin | Per policy |
| `RECEIVED_AT_BRANCH` | `OUT_FOR_DELIVERY` | operator (same branch), admin | Delivery assignment/dispatch recorded |
| `RECEIVED_AT_BRANCH` | `CANCELLED` | admin (or operator per policy) | Only before out-for-delivery; reason required **[CONFIRM]** |
| `OUT_FOR_DELIVERY` | `DELIVERED` | operator (same branch), admin | Delivery confirmation; COD collected if applicable |
| `OUT_FOR_DELIVERY` | `DELIVERY_FAILED` | operator (same branch), admin | Failure reason required; attempt count incremented |
| `DELIVERY_FAILED` | `RETURNED_TO_BRANCH` | operator (same branch), admin | Parcel returned to branch |
| `RETURNED_TO_BRANCH` | `OUT_FOR_DELIVERY` | operator (same branch), admin | Retry allowed; max attempts not exceeded |
| `RETURNED_TO_BRANCH` | `RETURNED_TO_SENDER` | operator, admin | If used; reason recorded |
| `RETURNED_TO_BRANCH` | `CANCELLED` | admin | Exceptional case only **[CONFIRM]** |
| `DELIVERED` | (none) | - | Terminal; no further delivery status changes |
| `CANCELLED` | (none) | - | Terminal |

**All transitions:** require Zod-validated request, RBAC, branch/resource authorization, and immutable event creation.

---

## 5. Same-Branch Delivery Workflow (Detailed)

**Assumed meaning (to confirm):** the parcel is accepted, processed, and delivered by the same branch (local delivery). No inter-branch line-haul/transfer.

### Happy path
1. **Booking created** (`BOOKED`) — customer online or operator at counter. System generates tracking ID and initial event.
2. **Branch receives parcel** (`RECEIVED_AT_BRANCH`) — operator confirms physical receipt.
3. **Dispatch for delivery** (`OUT_FOR_DELIVERY`) — operator assigns/marks out for delivery.
4. **Delivered** (`DELIVERED`) — operator confirms delivery. If COD, collect COD and record collection.

### Required event metadata (examples)
- `BOOKED`: creator, channel (`online`/`counter`), branch.
- `OUT_FOR_DELIVERY`: rider/courier name or ID (if tracked) **[OPEN QUESTION]**.
- `DELIVERY_FAILED`: reason code/text, attempt number.
- `DELIVERED`: receiver confirmation note/OTP reference (if used) **[OPEN QUESTION]**.

---

## 6. Failed Delivery and Retry

### Failure handling
- Transition `OUT_FOR_DELIVERY -> DELIVERY_FAILED` requires:
  - failure reason (required)
  - actor (operator/admin)
  - timestamp
  - increment `deliveryAttemptCount`
- Next step is typically `RETURNED_TO_BRANCH` (or direct reattempt same day if allowed — **[OPEN QUESTION]**).

### Retry rules (proposed, confirm)
- Max delivery attempts: **3**. **[ASSUMPTION]**
- Retry allowed only from `RETURNED_TO_BRANCH` to `OUT_FOR_DELIVERY`.
- After max attempts exceeded, parcel moves to `RETURNED_TO_SENDER` or awaits admin decision. **[OPEN QUESTION]**
- Each attempt creates an event with attempt number.

### Failure reason codes (suggested)
`RECEIVER_UNAVAILABLE`, `WRONG_ADDRESS`, `PHONE_UNREACHABLE`, `RECEIVER_REFUSED`, `PAYMENT_ISSUE` (COD refusal), `OTHER` (note required).

---

## 7. Cancellation Rules

| Scenario | Who can cancel | Conditions |
|---|---|---|
| Customer cancels own online booking | Customer | Only while `BOOKED`/`PICKUP_PENDING` and before branch processing; no irreversible handoff. **[ASSUMPTION]** |
| Operator cancels counter booking | Operator (same branch) | Only before `OUT_FOR_DELIVERY`; reason required. **[ASSUMPTION]** |
| Admin cancels | Admin | Any non-terminal state with reason; audited. **[ASSUMPTION]** |

**Cancellation constraints:**
- Cannot cancel `DELIVERED`.
- Cancelling a prepaid parcel with successful payment requires refund/settlement decision. **[OPEN QUESTION / CONFLICT]**
- Cancellation creates immutable event with reason and actor.

---

## 8. COD Delivery Rules

- If `paymentType` includes COD (or parcel has `codAmount > 0`):
  - `codStatus` starts as `pending`.
  - On `DELIVERED`, operator must record COD collection (amount collected, time, collector) unless business allows partial/waived collection. **[CONFIRM]**
  - `COD_COLLECTED` event/audit entry is created.
- COD cannot be marked collected before delivery unless there is an explicit pre-collection flow (not stated). **[ASSUMPTION: disallow]**
- If receiver refuses COD, delivery may be `DELIVERY_FAILED` with reason `PAYMENT_ISSUE`.
- COD settlement to merchant/sender is a back-office process (reporting/status) — **[OPEN QUESTION]**.

---

## 9. Payment Interaction (Prepaid)

- Prepaid payment success does **not** automatically mark parcel delivered; it only confirms payment.
- Recommended parcel/payment interaction:
  - Parcel created as `BOOKED` with `paymentStatus=pending/unpaid`.
  - If prepaid and unpaid after timeout, booking may expire/cancel. **[OPEN QUESTION]**
  - Operator may be blocked from `OUT_FOR_DELIVERY` until prepaid is confirmed. **[BUSINESS DECISION NEEDED]**

---

## 10. Authorization Matrix (Workflow Actions)

| Action | Visitor | Customer | Operator | Admin |
|---|---|---:|---:|---:|
| Public tracking (limited) | Yes | Yes | Yes | Yes |
| Create booking (self) | No | Yes (if enabled) | No | Yes |
| Create booking (counter) | No | No | Yes (own branch) | Yes |
| View parcel detail | No | Own only | Branch only | All |
| Transition status | No | No (except cancel request if allowed) | Branch only, allowed transitions | All, allowed transitions |
| Record COD collection | No | No | Branch only | Yes |
| Override/correct state | No | No | No | Yes (with audit reason) |

---

## 11. Event Sourcing-Lite Rules

- `parcel_events` is the source of truth for history.
- Current `parcel.status` is a mutable projection for fast queries.
- Every transition writes event first/atomically with status update (transaction).
- Events are never deleted or edited.
- If a mistake occurs, create a corrective event and (if admin-approved) a new transition with audit reason.

---

## 12. Open Decisions

1. Exact status names and whether pickup is supported.
2. Same-branch only vs inter-branch transfer.
3. Max delivery attempts and retry window.
4. Whether prepaid payment must clear before dispatch.
5. Who can cancel and until which status.
6. COD partial collection / refusal handling.
7. Proof of delivery (signature/OTP/photo) — not stated.
8. Whether customer can create bookings online in MVP.
