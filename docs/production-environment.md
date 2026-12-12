# Production Environment Reference (ParcelPro)

This document describes the **actual** environment variables used by the repository. It does not invent variables.

## Server (`server/.env`)

Validated at startup by `server/src/config/env.ts` (Zod). Startup fails on invalid config.

| Variable | Required | Purpose | Production rule |
|---|---|---|---|
| `NODE_ENV` | yes (default `development`) | Runtime mode | Use `production` for staging/prod deployments. |
| `PORT` | yes (default `5000`) | HTTP listen port | Match platform/proxy config. |
| `MONGO_URI` | yes | MongoDB connection string | Must point to production/staging MongoDB replica set (transactions required). Never use test URI in prod. |
| `CORS_ORIGIN` | yes | Comma-separated explicit allowed browser origins | No wildcard `*`. Must be explicit `https://...` origins in production. |
| `APP_NAME` | no | Service name | Optional. |
| `JWT_ACCESS_SECRET` | yes | Access-token signing secret | Min 32 chars; placeholder values rejected in production. Keep secret. |
| `JWT_ACCESS_EXPIRES_IN` | no (default `15m`) | Access token TTL | Keep short. |
| `REFRESH_TOKEN_EXPIRES_DAYS` | no | Refresh session TTL | Tune per policy. |
| `REFRESH_TOKEN_COOKIE_NAME` | no | Refresh cookie name | Keep consistent with client. |
| `CSRF_COOKIE_NAME` | no | CSRF cookie name | Must match client `NEXT_PUBLIC_CSRF_COOKIE_NAME`. |
| `COOKIE_SECURE` | no (default `false`) | Secure cookie flag | **Must be `true` in production (HTTPS).** |
| `COOKIE_SAME_SITE` | no | Cookie SameSite | `strict`/`lax`/`none`; `none` requires secure cookies. |
| `COOKIE_DOMAIN` | no | Cookie domain | Set only when needed for domain scope. |
| `TRUST_PROXY` | no (default `false`) | Express trust proxy | Set `true` behind reverse proxy/LB so secure/IP handling is correct. |
| `PASSWORD_RESET_TOKEN_EXPIRES_MINUTES` | no | Reset token TTL | Reasonable short TTL. |
| `PASSWORD_RESET_URL_BASE` | yes | Frontend reset URL base | Must be real frontend HTTPS URL in production. |
| `GOOGLE_CLIENT_ID` | no | Google ID token audience | Set only if Google login used. |
| `GOOGLE_CLIENT_SECRET` | no | Unused by ID-token verification flow | Do not set unless a future flow requires it. |
| `GOOGLE_OAUTH_REDIRECT_URI` | no | OAuth redirect (if used) | HTTPS in production. |
| `ADMIN_BOOTSTRAP_EMAIL/PASSWORD` | no | One-time bootstrap command only | Do not use as runtime production auth mechanism; keep unset after bootstrap. |
| `SMTP_*` | no | Password reset mailer | Configure all-or-none (`HOST/PORT/FROM`; `USER/PASS` together). |
| `RATE_LIMIT_*` | no | Rate limits | Tune for production traffic. |
| `TRACKING_RATE_LIMIT_*` | no | Public tracking rate limit | Keep strict. |
| `SSLCOMMERZ_STORE_ID/PASSWORD` | required in production | Gateway credentials | Real secrets via secret manager; never commit. |
| `SSLCOMMERZ_IS_SANDBOX` | no (default `true`) | Sandbox/production endpoint selection | `false` for real production; `true` for sandbox/staging. Must be explicit. |
| `SSLCOMMERZ_*_URL` | required in production | Success/fail/cancel/IPN callback URLs | Public HTTPS URLs reachable by SSLCommerz. |
| `SSLCOMMERZ_INIT_URL/VALIDATION_URL` | no | Gateway endpoint override | Leave empty to use official sandbox/production defaults. |
| `SSLCOMMERZ_REQUEST_TIMEOUT_MS` | no | Gateway timeout | Keep bounded. |
| `PAYMENT_*_RATE_LIMIT_*` | no | Payment endpoint limits | Keep enabled. |
| `FRONTEND_PAYMENT_RESULT_URL_BASE` | required in production | Redirect target after gateway callback | Explicit HTTPS frontend URL. |

## Client (`client/.env.local` / platform env)

| Variable | Required | Purpose | Production rule |
|---|---|---|---|
| `NEXT_PUBLIC_APP_NAME` | no | UI name | Safe to expose. |
| `NEXT_PUBLIC_API_BASE_URL` | **required for production build** | Backend API base (`.../api/v1`) | Must be explicit HTTPS API URL in staging/production. No localhost. |
| `NEXT_PUBLIC_CSRF_COOKIE_NAME` | yes (default exists) | CSRF cookie name | Must match server. |

## Secret handling rules
- Never commit `.env`/`.env.local` or real credentials.
- Never expose server secrets in `NEXT_PUBLIC_*` variables.
- Use platform secret manager / protected CI variables for production values.
- Rotate JWT/DB/SMTP/SSLCommerz secrets on compromise.

## Safe production validation behavior (actual)
- Server refuses startup on invalid env config (`server/src/config/env.ts`).
- Production checks reject placeholder JWT secret, `COOKIE_SECURE=false`, wildcard/invalid/non-HTTPS CORS origins, missing SSLCommerz config, missing explicit frontend payment result URL.
- Client production build/runtime API URL resolver throws when `NEXT_PUBLIC_API_BASE_URL` is missing (`client/src/lib/api-client.ts`).
