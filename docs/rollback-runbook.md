# Rollback Runbook (ParcelPro)

## Principles
- Roll back application code/config, not business data.
- Do not delete MongoDB data as a rollback shortcut.
- Do not manually mark payments successful without gateway validation evidence.

## When to roll back
- `/api/v1/ready` fails after deploy (DB/config regression)
- Auth/session/CSRF failures across users
- Payment callback/validation errors causing incorrect states
- Elevated 5xx rates or broken critical workflows

## Pre-rollback checks
1. Confirm scope (frontend, backend, or both).
2. Capture logs, request IDs, deploy version, and error samples.
3. Check `/api/v1/health` and `/api/v1/ready`.
4. For payment incidents, capture `tran_id`/`val_id` and audit logs before action.

## Rollback procedure
### Backend
1. Redeploy previous known-good backend release artifact/image/commit.
2. Restore previous known-good env vars/secrets (except rotated compromised secrets).
3. Restart backend.
4. Verify `/api/v1/health` = 200 and `/api/v1/ready` = 200.

### Frontend
1. Redeploy previous known-good frontend build.
2. Ensure `NEXT_PUBLIC_API_BASE_URL` points to correct backend `/api/v1`.
3. Verify login, dashboard routing, and parcel detail/payment result pages.

### Database
- No schema rollback/destructive restore by default.
- If a bad migration/data change occurred, use pre-release backup restore in controlled maintenance window (see `docs/database-operations.md`).

## Post-rollback smoke tests
- Login/logout/refresh (customer + staff)
- Parcel list/detail/tracking
- Operator/admin protected pages
- Payment status lookup (no new settlement side effects)
- Error logs clean of startup/env/DB connection errors

## Communication / evidence
- Record incident time, impacted workflows, rollback version, and verification results.
- Open follow-up issue with root cause and fix plan before redeploy.
