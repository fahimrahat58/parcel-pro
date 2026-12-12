# Release Checklist / External Verification

Phase 07 status remains: **IMPLEMENTATION COMPLETE — EXTERNAL VERIFICATION PENDING**.
Phase 08 status: **IMPLEMENTATION COMPLETE — EXTERNAL DEPLOYMENT/VERIFICATION PENDING**.

## A. Automated/local checks (record actual results)
- [x] Client tests (`client`: `npm run test`) — PASS (6/6)
- [x] Client typecheck (`npm run typecheck`) — PASS
- [x] Client lint (`npm run lint`) — PASS
- [x] Client production build (`npm run build`, with explicit API base URL) — PASS
- [x] Server typecheck (`npm run typecheck`) — PASS
- [x] Server lint (`npm run lint`) — PASS
- [x] Server tests (`npm run test`) — PASS (28 passed / 8 skipped files; 178 passed / 63 skipped tests)
- [x] Server production build (`npm run build`) — PASS
- [x] Production env validation checks (invalid config fails startup) — PASS (isolated harness)
- [x] Health/readiness behavior (`/api/v1/health`, `/api/v1/ready`) — PASS (local harness; readiness 503 when DB disconnected)

## B. Environment/external prerequisites (BLOCKED/PENDING)
- [ ] MongoDB replica set available for staging/production (transactions required)
- [ ] Run authorized RS integration tests only against `mongodb://127.0.0.1:27018/parcelpro_p3g_test?replicaSet=rs0` (or approved equivalent) — BLOCKED (127.0.0.1:27018 unreachable in this run)
- [ ] Real SSLCommerz sandbox credentials configured in secure env — PENDING
- [ ] Public HTTPS callback/IPN URLs reachable by SSLCommerz — PENDING
- [ ] Live SSLCommerz sandbox E2E (success/fail/cancel + IPN + backend validation/idempotency) — PENDING
- [ ] Staging deployment completed — PENDING
- [ ] Staging post-deploy smoke tests passed — PENDING
- [ ] Production deployment completed — PENDING (explicit authorization required)
- [ ] Production smoke tests passed — PENDING

## C. Post-deployment smoke tests (run after deploy)
- [ ] `GET /api/v1/health` returns 200
- [ ] `GET /api/v1/ready` returns 200 (DB connected)
- [ ] Frontend loads over HTTPS and calls correct API base URL
- [ ] Customer register/login/logout/refresh works (cookies + CSRF/origin)
- [ ] Operator/admin login and role routing work
- [ ] Customer booking/quote/list/detail/tracking work
- [ ] Operator branch-scoped parcel actions work; cross-branch access denied
- [ ] Admin users/branches/reports/audit pages load
- [ ] SSLCommerz initiate returns gateway URL; callback returns to frontend result; backend status is authoritative
- [ ] Public tracking hides private fields
- [ ] No secrets/stack traces exposed in responses

## D. Release evidence to capture
- Deployment IDs/versions, commit SHA, env target (staging/prod)
- Health/readiness screenshots/logs
- SSLCommerz sandbox transaction IDs and backend verification evidence
- DB backup confirmation before production release
- Smoke test results and sign-off
