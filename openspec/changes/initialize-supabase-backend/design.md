## Context

The current repository is a stock Vite + React frontend scaffold with no backend code, no database schema, and no authenticated application flows. The product plan in `PICKEMPLAN.md` already assumes a Supabase backend with Postgres, Auth, RLS, and scheduled MLB data sync, so the main design question is not whether to add a backend at all, but how to initialize one without overbuilding a separate service tier.

The first backend change needs to support two kinds of work:

1. Product data ownership: users, leagues, league membership, picks, games, and standings.
2. Privileged ingestion: syncing MLB teams, schedules, and final results from the public StatsAPI.

This foundation also needs to keep the app multi-sport-ready from day one, because the data model is meant to expand beyond MLB even if v1 only ships baseball.

## Goals / Non-Goals

**Goals:**
- Adopt a backend that matches the existing product plan and can ship quickly.
- Keep the frontend thin by letting authenticated clients use Supabase directly for allowed reads and writes.
- Enforce league access and pick locking in the database, not just in React code.
- Establish a clean migration-based workflow that works for local development and future hosted deployment.
- Create a safe privileged path for MLB ingestion and cron execution.

**Non-Goals:**
- Building the full Today, Leagues, and Leaderboard UI in this change.
- Supporting non-MLB sports in the initial implementation.
- Adding push notifications, comments, or season-long achievements.
- Introducing a separate Express, NestJS, or custom REST API for ordinary CRUD.

## Decisions

### 1. Use Supabase as the application backend

We will use Supabase for Postgres, Auth, RLS, and backend automation.

Why this over a custom Node API:
- The product plan already depends on Postgres, Auth, and RLS semantics.
- The app mostly needs structured CRUD plus one privileged sync path, not a broad custom service layer.
- It reduces initial infrastructure and lets the React client talk directly to the backend for safe operations.

Alternatives considered:
- Custom Node/Express API + Postgres: more flexible later, but too much setup cost for v1 and duplicates authorization logic the database can already enforce.
- Firebase: faster auth setup, but weaker fit for relational standings, joins, and derived leaderboard queries.

### 2. Use direct client access for user-scoped flows, Edge Functions for privileged workflows

Authenticated browser clients will read and write through Supabase JS under RLS for normal league and pick flows. Privileged operations such as MLB sync will run through an Edge Function or equivalent server-side Supabase execution path using protected credentials.

Why:
- League reads and pick upserts map cleanly to row-scoped authorization.
- MLB ingestion needs privileged writes and scheduling, which should not be exposed to the browser.
- This avoids inventing a general-purpose API server before there is a proven need.

Alternatives considered:
- Route every request through a custom backend: unnecessary complexity for the first milestone.
- Let the browser call the MLB API and write directly: unsafe and hard to secure, especially for cron-driven updates.

### 3. Keep the schema sport-agnostic from the first migration

The initial migration will include `sports`, `teams`, `games`, `leagues`, `league_members`, and `picks`, with external IDs scoped per sport.

Why:
- The product plan already anticipates NFL/NBA/NHL expansion.
- A sport-agnostic model is inexpensive now and expensive to retrofit later.

Alternatives considered:
- MLB-only table names and assumptions: faster for a day, but creates avoidable rewrite pressure as soon as a second sport is added.

### 4. Enforce pick locks and access control in SQL policies and database logic

Pick write rules will be enforced by database-side policies and, where needed, supporting SQL logic so direct client requests cannot bypass lock timing or ownership rules.

Why:
- Pick integrity is a core product rule.
- Client-only validation is trivial to bypass.

Alternatives considered:
- React-only lock checks: unacceptable because direct API calls could still mutate picks.
- Server-only enforcement in a custom API route: workable, but duplicates authorization that RLS should already own.

### 5. Derive standings from final games instead of storing mutable point totals

Leaderboard totals will be computed from `picks` joined with finalized `games`, likely through a database view or RPC-backed query layer that preserves row security expectations.

Why:
- Derived standings remove the need for a separate scoring job and prevent stale totals.
- Final-game resolution is deterministic from existing data.

Alternatives considered:
- Persisted points table: simpler reads, but introduces synchronization risk and repair complexity.

## Risks / Trade-offs

- `Supabase lock-in` -> Acceptable for v1 because the core value is fast delivery; the domain model remains portable SQL.
- `RLS policy mistakes can silently block or overexpose data` -> Add policy-focused validation, keep policies narrow, and test member/non-member access paths early.
- `Views can create accidental authorization gaps if exposed incorrectly` -> Use a security-aware read model strategy and review public exposure before shipping leaderboard queries.
- `Cron and sync cadence are operational concerns, not just schema concerns` -> Keep cadence configurable and make sync idempotent so retries are safe.
- `MLB API shape changes or outages can stall fresh game data` -> Persist last-known data, log failures, and retry on the next scheduled run.

## Migration Plan

1. Initialize the Supabase project files in the repo and commit baseline configuration.
2. Create the first migration for the core relational schema, constraints, and RLS policies.
3. Seed baseline sport metadata for MLB and any required local development fixtures.
4. Add the privileged MLB sync execution path and wire it to local/manual invocation first.
5. Add frontend environment configuration plus a shared Supabase client module.
6. After local verification, connect the hosted Supabase project and configure cron for scheduled sync.

Rollback strategy:
- Revert the application code and migrations in git before production use.
- For hosted environments, disable scheduled sync first, then roll back schema changes with a corrective migration rather than manual table edits.

## Open Questions

- Should scheduled sync use Supabase `pg_cron`, an Edge Function scheduler, or Vercel Cron calling a protected endpoint?
- Should invite code generation live purely in SQL, in application code, or in a privileged function?
- Should the leaderboard be exposed as a `security_invoker` view, a Postgres function, or a server-side query wrapper?
