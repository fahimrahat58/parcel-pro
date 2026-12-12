# Database Operations (MongoDB)

## 1. Runtime requirements (actual)
- Server connects with Mongoose (`server/src/database/connect.ts`) using `MONGO_URI`.
- Transaction-backed flows use `runInTransaction` (`server/src/utils/mongo-transaction.ts`) and fail with `MONGODB_TRANSACTIONS_REQUIRED` when MongoDB transactions are unsupported.
- **MongoDB replica set (or mongos) is required** for auth/session rotation/password reset/payment settlement and other transaction-backed operations.
- Readiness endpoint (`/api/v1/ready`) reports not ready when DB is disconnected.

## 2. Startup / readiness
- Startup attempts DB connect; if initial connect fails, API process still starts and logs error, but `/api/v1/ready` returns 503 until DB is connected.
- For production, treat readiness 503 as not deployable / remove from load balancer.

## 3. Indexes and data integrity
- Schemas define indexes/unique constraints (e.g. users, sessions, branches, parcels, payments, audit logs, etc.). Mongoose registers indexes from schema definitions.
- Before production cutover, verify indexes exist on the target DB (especially unique email/tracking/transaction identifiers) using MongoDB shell/admin tooling.
- Do not create/modify production data during application deployment.

### Safe index verification (read-only)
Use `mongosh` against the target environment (authorized operators only):
```javascript
db.users.getIndexes()
db.authsessions.getIndexes()
db.parcels.getIndexes()
db.payments.getIndexes()
```
(Adjust collection names to actual Mongoose pluralized names in target DB.)

## 4. Backup procedure (operator-run)
Perform backups from the MongoDB deployment, not from the app process.
- Use managed MongoDB backups/snapshots where available (preferred).
- For self-managed replica set, use `mongodump` with authenticated access over secure network:
```bash
mongodump --uri="<MONGO_URI>" --out="/secure/backup/location/parcelpro-YYYYMMDD-HHMMSS"
```
- Store backups encrypted, access-controlled, and retention-managed.
- Back up before schema/index changes and before releases.

## 5. Restore procedure (operator-run)
- Restore to an isolated staging/verification environment first whenever possible.
- For `mongodump` backups:
```bash
mongorestore --uri="<MONGO_URI>" --drop=false "/secure/backup/location/parcelpro-YYYYMMDD-HHMMSS"
```
- Use `--drop` only with explicit change control and understanding of data loss risk.
- After restore, verify app readiness, login, parcel lookup, and payment/audit record integrity.

## 6. Recovery considerations
- If payment callbacks were received during outage, rely on idempotent payment verification/reconciliation (server-side validation) before manual adjustments.
- Do not manually mark payments paid without gateway validation evidence.
- Keep audit logs; investigate via admin audit/report endpoints after recovery.
- If replica set is unavailable, transaction-backed operations may fail with `MONGODB_TRANSACTIONS_REQUIRED`; restore replica set health first.

## 7. Not performed
No backup/restore was executed in this phase. No production DB was created, migrated, or modified.
