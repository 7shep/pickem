## ADDED Requirements

### Requirement: Supabase backend workspace
The system SHALL provide a Supabase project configuration in the repository so developers can run the backend locally and connect the frontend with environment-based credentials.

#### Scenario: Local backend bootstrap is available
- **WHEN** a developer sets up the project for backend work
- **THEN** the repository includes the Supabase project structure, local configuration, and documented environment variables required to start the backend stack

### Requirement: Core relational data model
The system SHALL define a relational schema for sports, teams, games, leagues, league_members, and picks with primary keys, foreign keys, and uniqueness constraints that preserve pick'em integrity.

#### Scenario: Pick data is constrained to one pick per user per game
- **WHEN** an authenticated user creates or updates a pick
- **THEN** the database enforces that only one pick exists for the same `(user_id, game_id)` pair

#### Scenario: External sports data can be upserted safely
- **WHEN** backend sync processes write teams or games from MLB data
- **THEN** the schema supports stable external identifiers per sport so repeated imports update existing rows instead of creating duplicates

### Requirement: Authenticated league access
The system SHALL use Supabase Auth and Row-Level Security so users can access only the leagues they belong to and can create or change only their own picks.

#### Scenario: League members can read their shared league data
- **WHEN** an authenticated user belongs to a league
- **THEN** that user can read the league, its members, related games, and their own picks within the app's allowed queries

#### Scenario: Non-members are denied league access
- **WHEN** an authenticated user attempts to read or mutate a league they do not belong to
- **THEN** the database denies the operation

### Requirement: Pick lock enforcement
The system SHALL reject pick inserts or updates at or after the scheduled game start time through server-side database enforcement.

#### Scenario: Pick updates are allowed before lock time
- **WHEN** a user submits or changes a pick before the game's `start_time`
- **THEN** the database accepts the write if all other constraints pass

#### Scenario: Pick updates are blocked after lock time
- **WHEN** a user submits or changes a pick at or after the game's `start_time`
- **THEN** the database rejects the write even if the client attempts it directly

### Requirement: Derived leaderboard results
The system SHALL derive standings from picks and finalized games instead of storing duplicated point totals in mutable application tables.

#### Scenario: Finalized games contribute to standings
- **WHEN** a game has `status = 'final'` and `winner_team_id` is set
- **THEN** league leaderboard queries compute correct-pick totals from that game for participating users
