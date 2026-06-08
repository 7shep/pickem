# pickem

MLB pick'em is now wired for a Supabase-first backend foundation. The frontend remains a Vite + React app, while the repo now includes the local Supabase project, the first database migration, and an MLB sync Edge Function.

## Prerequisites

- Node.js 20+
- Docker Desktop running locally

## Frontend Environment

Copy `.env.example` to `.env.local` and fill in the values:

```bash
cp .env.example .env.local
```

Required frontend variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

These are browser-safe values only. Never expose the service role key in Vite env files.

## Local Supabase Workflow

The official Supabase CLI is installed as a dev dependency, so use the local binary through `npm` scripts:

```bash
npm run supabase:start
npm run supabase:status
```

The generated local project lives under `supabase/`. This folder is intended to stay in version control.

Useful commands:

```bash
npm run supabase:start
npm run supabase:status
npm run supabase:stop
npm run supabase:functions:serve
```

Create future migrations with:

```bash
npm run supabase:migration:new -- <descriptive-name>
```

## Backend Layout

- `supabase/config.toml`: local project config
- `supabase/migrations/20260608033757_initialize_backend_foundation.sql`: core schema, RLS, triggers, leaderboard view
- `supabase/seed.sql`: baseline MLB sport seed
- `supabase/functions/sync-mlb-schedule/index.ts`: privileged MLB schedule ingestion function

## MLB Sync Function

The sync function is intentionally server-side only. It uses the service role key and optionally checks `MLB_SYNC_SECRET` before accepting requests.

For local function secrets, copy `supabase/functions/.env.example` to `supabase/functions/.env.local` and set:

- `MLB_SYNC_SECRET`

Then serve the function locally:

```bash
npm run supabase:functions:serve
```

Example request:

```bash
curl -i ^
  -X POST "http://127.0.0.1:54321/functions/v1/sync-mlb-schedule" ^
  -H "Content-Type: application/json" ^
  -H "Authorization: Bearer your-local-sync-secret" ^
  -d "{\"date\":\"2026-06-07\"}"
```

The function upserts teams and games by external MLB identifiers so repeated runs are safe.

## Scheduling

This repo documents the scheduling path instead of forcing a single hosted setup. The intended production flow is:

1. Deploy the `sync-mlb-schedule` Edge Function.
2. Store `MLB_SYNC_SECRET` in hosted function secrets.
3. Trigger the function on a schedule from either:
   - Supabase-managed cron plus an HTTP call, or
   - Vercel Cron calling the deployed function URL.

The privileged secret keeps this out of normal browser traffic.

## Verification

When Docker is available, verify the backend foundation with:

```bash
npm run supabase:start
npm run supabase:status
npm run build
```

Then test:

- Authenticated client reads against public schedule tables
- Member-scoped league reads
- Pick updates before and after game lock
- Re-running the MLB sync function for the same date
