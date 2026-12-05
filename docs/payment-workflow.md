# ParcelPro — Payment Workflow (SSLCommerz)

**Project:** ParcelPro | **Client:** Bangla Express Courier Ltd.  
**Phase:** 00 — Business Analysis & System Design

> **Gateway:** SSLCommerz Hosted Checkout. **Environment:** Sandbox first. **Required integrations:** IPN + Order Validation API.  
> **Non-negotiable rules:** Payment processing must be idempotent. Never trust frontend payment status or amounts.

---

## 1. Goals

- Accept prepaid payments securely via SSLCommerz hosted checkout.
- Keep backend as the authority for payment amount, status, and parcel payment state.
- Handle duplicate/delayed/out-of-order gateway notifications safely.
- Provide auditable reconciliation for admins.

---

## 2. Payment Concepts

| Term | Meaning |
|---|---|
| Payment Attempt | A backend-created record representing one attempt to pay a specific amount for a parcel |
| `tran_id` | Merchant-generated unique transaction ID sent to SSLCommerz; primary lookup key |
| `val_id` | SSLCommerz validation ID returned on success/IPN; used for validation API |
| IPN | Instant Payment Notification (server-to-server callback from SSLCommerz) |
| Validation API | Server-to-server API call to SSLCommerz to verify transaction authenticity and details |

**Assumption:** one parcel can have multiple payment attempts (retries), but only one successful settled attempt for the same payable purpose.

---

## 3. End-to-End Checkout Lifecycle

```text
Customer clicks Pay
  -> Frontend calls Backend: POST /payments/sslcommerz/initiate
  -> Backend validates eligibility + computes amount from parcel
  -> Backend creates Payment Attempt (initiated/pending) + tran_id
  -> Backend calls SSLCommerz init API (server-side)
  -> SSLCommerz returns GatewayPageURL/session
  -> Backend stores session info, returns redirect URL to frontend
  -> Frontend redirects browser to SSLCommerz Hosted Checkout
  -> Customer pays (or fails/cancels)
  -> SSLCommerz redirects browser to success/fail/cancel URL (frontend/backend pages)
  -> SSLCommerz sends IPN to backend (async, may repeat)
  -> Backend verifies + validates via Order Validation API
  -> Backend updates Payment Attempt + Parcel payment state idempotently
  -> Frontend shows status by querying backend (source of truth)
```

---

## 4. Payment Attempt States

| Status | Meaning |
|---|---|
| `INITIATED` | Attempt created locally before/at gateway session creation |
| `PENDING` | Gateway session created; awaiting customer/gateway outcome |
| `VALIDATING` | IPN/redirect received; validation in progress (optional transient) |
| `PAID` | Validation succeeded and amount/currency/tran_id matched |
| `FAILED` | Gateway reported failure or validation failed |
| `CANCELLED` | Customer cancelled at gateway |
| `EXPIRED` | Session/attempt expired before completion **[policy TBD]** |
| `REFUNDED` | Refunded after paid (only if refund flow is implemented) **[OPEN QUESTION]** |

### Allowed transitions
- `INITIATED -> PENDING -> VALIDATING -> PAID`
- `INITIATED/PENDING -> FAILED`
- `PENDING -> CANCELLED`
- `PENDING -> EXPIRED`
- `PAID -> REFUNDED` (admin-controlled, only if supported)

Any transition must be idempotent: applying the same terminal outcome twice is a no-op success.

---

## 5. Initiation Rules (Server-Side)

Backend must:
1. Authenticate user (customer) and authorize parcel ownership.
2. Load parcel and verify it is payable (correct status, not already paid, not cancelled). **[rules TBD]**
3. Compute payable amount from parcel/server pricing logic (never from client).
4. Create/reuse a pending attempt using idempotency strategy (see §8).
5. Call SSLCommerz session API with:
   - `tran_id` (unique)
   - `total_amount` (server amount)
   - `currency` = `BDT`
   - success/fail/cancel/IPN URLs (backend-controlled)
   - product/profile/customer/shipping fields (sanitized)
6. Store gateway session key/response metadata (sanitized).
7. Return only the gateway redirect URL and attempt reference to frontend.

**Reject initiation when:**
- parcel not found / not owned
- parcel not eligible for online payment
- amount is zero/invalid
- active paid attempt already exists
- user/parcel/branch state invalid

---

## 6. IPN Processing

### 6.1 Endpoint behavior
- IPN endpoint is public (called by SSLCommerz) but must not trust payload.
- Accept POST (and support GET only if required by gateway config; prefer POST).
- Respond quickly with 200 after safe receipt/queuing; processing must be idempotent.

### 6.2 Processing steps
1. **Receive** payload; log sanitized metadata (no secrets).
2. **Extract** `tran_id`, `val_id`, `status`, `amount`, `currency`, etc.
3. **Lookup** payment attempt by `tran_id`.
4. **Idempotency check:**
   - if attempt already `PAID` with same validated `val_id/tran_id`, return success (no-op).
   - if already terminal with conflicting data, record audit and return success/no-op (do not overwrite blindly).
5. **Basic guard checks:** expected provider, attempt exists, not expired/cancelled in conflicting way.
6. **Call SSLCommerz Order Validation API** using `val_id` (and store_id/session context as required).
7. **Verify validation response:**
   - `status` indicates valid/successful (`VALID`/`VALIDATED` per SSLCommerz response) **[confirm exact values in sandbox]**
   - `tran_id` matches local attempt
   - `val_id` matches
   - `amount`/`currency` match server-expected amount/currency
   - `store_id`/merchant matches configured store
8. **Apply state transition atomically (transaction):**
   - mark payment `PAID` (or `FAILED`/`CANCELLED`)
   - set gateway IDs, validation snapshot, timestamps
   - update parcel `paymentStatus` (and parcel status only if business rule requires)
   - append parcel event (`payment_updated`)
   - append audit log
9. **Return 200**.

### 6.3 Failure handling
- If validation API call fails (network/timeout): keep attempt `PENDING/VALIDATING`, log error, allow retry/reconciliation.
- If validation returns mismatch: mark attempt `FAILED` (or `RISK_REVIEW`) and audit; do not mark parcel paid. **[RISK_REVIEW state optional]**
- Never mark paid based only on browser redirect or IPN payload without validation.

---

## 7. Browser Redirect (Success/Fail/Cancel)

- SSLCommerz may redirect the user browser to success/fail/cancel URLs.
- Redirects are **not authoritative** for payment finalization.
- Frontend should display a “processing/confirming payment” state and poll backend payment status endpoint.
- Backend redirect handlers may record a non-authoritative event and redirect user to frontend result page with `tran_id` (not payment truth).

---

## 8. Duplicate Notification Protection / Idempotency

### Sources of duplication
- IPN retries from SSLCommerz.
- User refreshes return URL.
- Double-click pay button / repeated initiation requests.
- Network retries causing repeated backend calls.

### Controls
- **Unique `tran_id`** per payment attempt (DB unique index).
- **Payment attempt lookup by `tran_id`** as primary key for IPN.
- **Idempotency key** for initiation endpoint (per user+parcel+amount+time window) **[ASSUMPTION]**.
- **State guard:** only allow legal transitions; terminal states ignore duplicate identical outcomes.
- **Validation match:** require `tran_id + val_id + amount + currency + merchant` match before `PAID`.
- **Atomic transaction:** payment+parcel+event update committed together.
- **Event/audit dedupe marker:** store `lastIpnPayloadHash` / processed `val_id` to detect repeats.
- **Safe retries:** handlers return success for already-processed duplicates.

---

## 9. Pending / Failed / Cancelled / Expired Payments

### Pending
- Remains pending until validated success/failure/cancel or expiry.
- Frontend shows pending and offers “refresh status”.

### Failed
- User may create a new attempt if parcel is still payable. **[ASSUMPTION]**
- Old failed attempt remains immutable in history (status updates only).

### Cancelled
- User cancelled on gateway; parcel remains unpaid.
- Allow retry by creating a new attempt.

### Expired
- If session expires (gateway timeout or local policy), mark expired.
- Expiry job/scheduler may be needed. **[SHOULD-HAVE; not in MVP unless required]**

---

## 10. Amount & Currency Rules

- Backend computes `amount` from parcel pricing rules and stores it in parcel/payment attempt.
- Frontend may display amount but cannot submit authoritative amount.
- SSLCommerz init uses backend amount only.
- Validation must compare:
  - expected amount == validated amount (define decimal normalization)
  - expected currency == `BDT`
- Any mismatch => do not settle; flag for reconciliation.

**[OPEN QUESTION]** Are delivery charge and COD both ever paid online? (brief suggests COD is collected on delivery; prepaid likely delivery charge only.)

---

## 11. Reconciliation

### Reconciliation cases
- IPN missed but customer paid (redirect seen).
- IPN received but validation API temporarily unavailable.
- Amount/status mismatch.
- Duplicate IPN with conflicting payload.
- Paid at gateway but local update failed before transaction commit.

### Reconciliation tools (admin/backend)
- Admin view: payment attempts, statuses, tran_id, val_id, parcel, expected vs gateway amount.
- Manual “revalidate” action: backend calls Validation API again using stored `val_id`/tran_id and applies idempotent rules. **[SHOULD-HAVE]**
- Scheduled reconciliation job for pending attempts older than threshold. **[SHOULD-HAVE]**

### Source of truth
- Local DB is source of truth for application state **after** successful validation.
- SSLCommerz validation API is source of truth for gateway payment confirmation.

---

## 12. Security Controls

- Store SSLCommerz credentials in backend env only.
- Verify all callbacks via Order Validation API.
- Do not expose store password/credentials to frontend.
- Use HTTPS in production for IPN/redirect URLs.
- Validate and sanitize all gateway payload fields.
- Rate-limit initiation endpoint.
- Audit all payment state changes and reconciliation actions.
- Redact sensitive payload fields in logs.

---

## 13. Test Scenarios (Sandbox)

- Successful prepaid payment (happy path).
- Failed payment.
- Cancelled payment.
- Duplicate IPN for same successful transaction.
- IPN arrives before/after browser redirect.
- Validation API transient failure then retry.
- Amount mismatch.
- Invalid tran_id/unknown parcel.
- Repeated initiate clicks (idempotency).
- Customer tries to pay someone else’s parcel (authorization failure).

---

## 14. Open Decisions

1. What exactly is payable online (delivery charge only?).
2. Can a parcel have multiple payable components?
3. Payment retry window and expiry policy.
4. Refund policy and workflow.
5. Whether dispatch is blocked until prepaid is confirmed.
6. Exact SSLCommerz sandbox credential/configuration details and return URL hosts.
7. Decimal/currency normalization rule (BDT integer/2-decimal).
8. Whether to support “easy checkout”/embedded flow (default: hosted checkout).
