## Why

The repo is currently a frontend-only Vite app, but the actual pick'em product depends on persistent users, leagues, games, picks, and standings. Initializing the backend now unblocks real feature work and avoids building UI flows against mock data that will be thrown away.

Supabase is the best fit for v1 because the existing product plan already assumes Postgres, Auth, Row-Level Security, and scheduled jobs. It gives us a fast path to a usable MLB season app without adding a separate API server before we need one.

## What Changes

- Initialize a Supabase-backed backend foundation for local development and hosted deployment.
- Add the first relational schema for sports, teams, games, leagues, league_members, and picks.
- Define the auth and authorization model with Row-Level Security for leagues and user-owned picks.
- Add a derived leaderboard read model so points are computed from final games instead of stored separately.
- Add an MLB sync backbone for importing teams, schedules, and results through a privileged server-side path.
- Add frontend integration boundaries for environment variables and the shared Supabase client.

## Capabilities

### New Capabilities
- `backend-foundation`: Bootstrap Supabase, create the core schema, enforce auth and RLS, and expose a safe application data layer to the React app.
- `mlb-sync-ingestion`: Import MLB teams and games idempotently, update game outcomes, and support scheduled sync execution.

### Modified Capabilities
- None.

## Impact

- New backend infrastructure in a committed `supabase/` project structure with migrations and configuration.
- New frontend integration work for environment variables, Supabase client setup, and authenticated data access.
- New database policies and read models that determine who can see and change league and pick data.
- New operational surface for cron-driven MLB ingestion and backend secrets management.
