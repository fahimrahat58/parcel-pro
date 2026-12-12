# Payment Release Readiness (SSLCommerz)

## Current implementation (actual)
- Initiation: authenticated customer calls backend `POST /api/v1/payments/sslcommerz/initiate`; backend creates payment record and requests SSLCommerz session.
- Callback/IPN endpoints (public, rate-limited): `/api/v1/payments/sslcommerz/success|fail|cancel|ipn` (GET/POST).
- Frontend redirects are **not trusted** as payment proof. Backend validates with SSLCommerz Validation API before settling paid state.
- Settlement is transaction-backed and idempotent; duplicate/invalid notifications are handled safely.

## Required environment variables
- `SSLCOMMERZ_STORE_ID`
- `SSLCOMMERZ_STORE_PASSWORD`
- `SSLCOMMERZ_IS_SANDBOX` (`true` sandbox, `false` real production)
- `SSLCOMMERZ_SUCCESS_URL`
- `SSLCOMMERZ_FAIL_URL`
- `SSLCOMMERZ_CANCEL_URL`
- `SSLCOMMERZ_IPN_URL`
- `SSLCOMMERZ_INIT_URL` (optional override; defaults by sandbox mode)
- `SSLCOMMERZ_VALIDATION_URL` (optional override; defaults by sandbox mode)
- `SSLCOMMERZ_REQUEST_TIMEOUT_MS`
- `FRONTEND_PAYMENT_RESULT_URL_BASE` (explicit in production)
- `PAYMENT_RATE_LIMIT_*` / `PAYMENT_CALLBACK_RATE_LIMIT_*`

## Sandbox vs production
- Sandbox uses SSLCommerz sandbox endpoints/credentials and `SSLCOMMERZ_IS_SANDBOX=true`.
- Real production uses live SSLCommerz credentials/endpoints and `SSLCOMMERZ_IS_SANDBOX=false`.
- Server rejects startup in `NODE_ENV=production` if SSLCommerz config is incomplete.

## Callback/IPN configuration
- Configure SSLCommerz to call backend public HTTPS URLs:
  - `https://<api-domain>/api/v1/payments/sslcommerz/success`
  - `https://<api-domain>/api/v1/payments/sslcommerz/fail`
  - `https://<api-domain>/api/v1/payments/sslcommerz/cancel`
  - `https://<api-domain>/api/v1/payments/sslcommerz/ipn`
- IPN must be reachable from SSLCommerz. Success/fail/cancel browser redirects also hit backend, which then redirects user to frontend result page.
- Frontend result page should poll backend payment status by tran/parcel (already implemented).

## Validation and safety rules (must remain)
- Server-side validation via SSLCommerz validator API before marking paid.
- Verify `tran_id`, `val_id`, amount, and currency match local payment/parcel records.
- Ignore mismatched/invalid notifications (no paid settlement on mismatch).
- Idempotent handling for duplicate IPN/success/fail/cancel callbacks.
- Transactional settlement updates payment + parcel + audit/event records consistently.
- No frontend callback trust. No fake success.

## Failure / unavailability behavior
- If gateway init fails: payment is not marked paid; initiation fails safely.
- If validation endpoint unavailable: callback handler does not settle as paid; IPN returns retryable non-2xx for gateway retry where applicable.
- If callbacks are missed, reconciliation can be performed by querying payment by tran_id and re-running server-side validation flow when gateway notification arrives.

## Release checklist (payment-specific)
- Sandbox credentials configured in staging.
- Callback/IPN URLs publicly reachable over HTTPS.
- Run real sandbox E2E (initiated -> redirected -> IPN/callback -> backend validation -> paid/failed/cancelled states).
- Verify duplicate IPN does not double-settle.
- Verify amount/currency mismatch is rejected.
- Switch to production credentials and `SSLCOMMERZ_IS_SANDBOX=false` only for real production.

## Status
No live SSLCommerz sandbox or production transaction was executed in this phase. External credential/callback verification is pending.
