# Deployment Guide (Provider-Neutral)

This guide is based on the actual ParcelPro repo structure: separate `client/` (Next.js) and `server/` (Express/TS) apps. No Docker/container config exists in the repo; do not introduce Docker unless your platform requires it.

## 1. Deployment model (actual)
- **Frontend**: Next.js app in `client/`. Build with `npm run build`, run with `npm run start` (Node server) or deploy to a Next.js-compatible platform.
- **Backend**: Express API in `server/`. Build with `npm run build`, run with `npm run start` (`node dist/server.js`).
- **Database**: MongoDB replica set (required for transaction-backed flows used by auth/password reset/payment/parcel operations).
- **Payments**: SSLCommerz callbacks/IPN must reach the backend public HTTPS endpoints.

## 2. Prerequisites
- Node.js 20+ / npm (repo tested with Node 24).
- HTTPS domains for frontend and backend (production cookies require HTTPS).
- MongoDB replica set (staging/prod). Connection string with credentials.
- SSLCommerz sandbox or production credentials + publicly reachable callback URLs.
- Secret manager / platform env var store.

## 3. Environment configuration
Configure env vars from:
- `server/.env.example` (see `docs/production-environment.md`)
- `client/.env.example`

Critical production server settings:
- `NODE_ENV=production`
- `TRUST_PROXY=true` when behind reverse proxy/LB
- `CORS_ORIGIN=https://<frontend-domain>` (explicit, comma-separated if multiple; no wildcard)
- `COOKIE_SECURE=true`, appropriate `COOKIE_SAME_SITE`
- `JWT_ACCESS_SECRET` strong random secret (>=32 chars, non-placeholder)
- `MONGO_URI` production replica-set URI
- SSLCommerz full config + explicit callback/IPN/result URLs
- `FRONTEND_PAYMENT_RESULT_URL_BASE=https://<frontend-domain>/dashboard/payments/result`

Critical production client setting:
- `NEXT_PUBLIC_API_BASE_URL=https://<backend-domain>/api/v1` (required for production build)

## 4. Build artifacts / commands
### Backend
```bash
cd server
npm ci
npm run typecheck
npm run lint
npm run test
npm run build
npm run start   # requires production env vars
```

### Frontend
```bash
cd client
npm ci
npm run typecheck
npm run lint
npm run test
npm run build   # requires NEXT_PUBLIC_API_BASE_URL for production
npm run start
```

## 5. Deployment order
1. Provision/verify MongoDB replica set and backups.
2. Deploy backend with production env vars.
3. Verify backend health/readiness (`/api/v1/health`, `/api/v1/ready`).
4. Deploy frontend with `NEXT_PUBLIC_API_BASE_URL` pointing to deployed backend `/api/v1`.
5. Verify CORS/cookies/CSRF by logging in from frontend domain.
6. Configure SSLCommerz callback/IPN URLs to backend HTTPS endpoints.
7. Run post-deployment smoke tests (see `docs/release-checklist.md`).

## 6. HTTPS / domain / proxy
- Terminate TLS at trusted reverse proxy/load balancer or platform.
- Forward `X-Forwarded-*` headers and set `TRUST_PROXY=true` on backend.
- Ensure backend is reachable only over HTTPS publicly.
- Set cookie domain only if required.

## 7. Health checks
- Liveness: `GET /api/v1/health` (process up). Use for restart/uptime checks.
- Readiness: `GET /api/v1/ready` (DB connected). Use for load balancer readiness; returns 503 when DB unavailable.

## 8. Rollback
See `docs/rollback-runbook.md`. Keep previous frontend/backend release available. Do not roll back by deleting DB data.

## 9. Docker decision
Docker is **not present** in this repository and is **not required** by the current codebase. Use platform-native Node deployment unless the target environment mandates containers. If containers are later required, add them as a separate reviewed change with build/runtime secret handling.

## 10. Actual deployment status
No actual staging/production deployment was performed by this Phase 08 implementation pass. Deployment remains an external action.
