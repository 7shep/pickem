## 1. Supabase Project Setup

- [x] 1.1 Initialize the repo-level Supabase project structure and document required local/frontend environment variables.
- [x] 1.2 Add the shared frontend Supabase client module and define where authenticated app code will consume it.

## 2. Core Schema And Security

- [x] 2.1 Create the initial migration for `sports`, `teams`, `games`, `leagues`, `league_members`, and `picks` with required keys and uniqueness constraints.
- [x] 2.2 Add Row-Level Security policies for league membership reads, user-owned picks, and server-enforced pick locking.
- [x] 2.3 Add the derived leaderboard read model and verify it computes standings from finalized games instead of stored totals.

## 3. MLB Sync Backbone

- [x] 3.1 Add the privileged MLB sync execution path for importing teams, schedules, and final results.
- [x] 3.2 Implement idempotent upsert behavior for external MLB identifiers and lifecycle status updates such as `final` and `postponed`.
- [x] 3.3 Document or configure the scheduled invocation path for recurring sync runs.

## 4. Integration And Validation

- [x] 4.1 Wire frontend configuration to the backend environment contract without exposing privileged credentials.
- [x] 4.2 Add backend setup documentation for local development, hosted project linkage, and migration workflow.
- [ ] 4.3 Verify the core flows locally: authenticated access, member-scoped league reads, pick lock rejection after start time, and sync re-run idempotency.
