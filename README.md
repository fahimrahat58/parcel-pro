# ParcelPro

ParcelPro is a courier management platform for Bangla Express Courier Ltd.

This repository contains two independent applications:

- `client/` - Next.js (App Router) frontend
- `server/` - Express + TypeScript backend API

## Phase 1 Scope

Phase 01 initializes the development environment only:

- Frontend and backend project foundations
- TypeScript strict mode
- Linting/formatting configuration
- Environment variable templates and startup validation (server)
- Basic API infrastructure (`/api/v1/health`, `/api/v1/health/db`)
- Centralized frontend API client

Not included in Phase 01: authentication, parcel booking, payments, dashboards, or business modules.

## Prerequisites

- Node.js 20+ (tested with Node 24)
- npm
- MongoDB (local or remote) for database health connectivity checks

## Project Structure

```text
.
├── docs/                  # Phase 00 planning and design documents (unchanged)
├── client/                # Next.js frontend
└── server/                # Express backend
```

## Local Setup

### 1. Install dependencies

```bash
cd client
npm install

cd ../server
npm install
```

### 2. Configure environment variables

Create environment files from the examples:

```bash
# Windows PowerShell (from repo root)
Copy-Item client/.env.example client/.env.local
Copy-Item server/.env.example server/.env
```

Update values as needed.

### 3. Run the applications

Run frontend and backend in separate terminals.

```bash
# Terminal 1 - server
cd server
npm run dev
```

```bash
# Terminal 2 - client
cd client
npm run dev
```

Default local URLs:

- Client: `http://localhost:3000`
- Server: `http://localhost:5000`
- Health (app): `http://localhost:5000/api/v1/health`
- Health (DB): `http://localhost:5000/api/v1/health/db`

## Environment Variables

### Client (`client/.env.example`)

- `NEXT_PUBLIC_APP_NAME` - Public app name
- `NEXT_PUBLIC_API_BASE_URL` - Backend API base URL (includes `/api/v1`)

### Server (`server/.env.example`)

- `NODE_ENV` - `development` | `test` | `production`
- `PORT` - Server port (default `5000`)
- `MONGO_URI` - MongoDB connection string
- `CORS_ORIGIN` - Allowed frontend origin
- `APP_NAME` - Service name used in health responses

## Development Commands

### Client (`client/`)

- `npm run dev` - Start Next.js dev server
- `npm run lint` - Run ESLint
- `npm run typecheck` - Run TypeScript type check
- `npm run build` - Create production build
- `npm run start` - Start production server
- `npm run format` - Format with Prettier
- `npm run format:check` - Check formatting

### Server (`server/`)

- `npm run dev` - Start API in watch mode (tsx)
- `npm run lint` - Run ESLint
- `npm run typecheck` - Run TypeScript type check
- `npm run build` - Compile TypeScript to `dist/`
- `npm run start` - Run compiled server
- `npm run format` - Format with Prettier
- `npm run format:check` - Check formatting

## Notes

- Keep secrets in local env files only (`.env`, `.env.local`); do not commit them.
- `/api/v1/health` reports application health and does not depend on MongoDB connectivity.
- `/api/v1/health/db` reports database connectivity separately and returns a failure status when disconnected.
