# PICKEM — MLB Pick'em (v1) Design

> A friends sports pick'em app. Pick game winners, earn points, climb a leaderboard
> with your group. MLB first; built multi-sport-ready so NFL/NBA/NHL plug in later.

**Status:** Design / pre-implementation
**Date:** 2026-06-07
**Owners:** Alex + friend (Queens University Web Dev Club)

---

## 1. Goals

- **Real product:** something the Web Dev Club friend group actually uses each week.
- **Portfolio piece:** clean repo, slick standings/stats UI, real external data.
- **Tool for ourselves:** usable *this summer* during the live MLB season.

**Non-goals (v1):** confidence points, score/prop predictions, other sports,
trash-talk/comments, push notifications. All deferred — see §8.

---

## 2. Core Loop

1. Each day the app syncs that day's MLB schedule from the data source.
2. Before a game's start time, a user picks the winner. **Picks lock at first pitch.**
3. When a game finishes, the scorer resolves it (correct pick = **+1 point**).
4. The leaderboard updates; users compare standings within their league.

---

## 3. Stack

Reusing the proven `free-together` stack so setup is fast and familiar.

| Layer            | Choice                                             |
| ---------------- | -------------------------------------------------- |
| Frontend         | Vite + React + TypeScript                          |
| Backend / DB     | Supabase (Postgres + Row-Level Security)           |
| Auth             | Supabase Auth                                      |
| Hosting          | Vercel                                             |
| Scheduled jobs   | Supabase cron (pg_cron) or Vercel Cron             |
| MLB data         | Public **MLB StatsAPI** (`statsapi.mlb.com`)       |

**MLB StatsAPI notes:** free, no API key required.
- Schedule + start times + status: `GET /api/v1/schedule?sportId=1&date=YYYY-MM-DD`
- Game status / final score: from the schedule feed's `status` + `teams.*.score`,
  or `GET /api/v1.1/game/{gamePk}/feed/live` for richer detail.
- Team list: `GET /api/v1/teams?sportId=1`.

---

## 4. Data Model (sport-agnostic from day one)

```
sports
  id            uuid pk
  key           text unique        -- 'mlb' (later: 'nfl','nba','nhl')
  name          text               -- 'MLB'
  active        boolean

teams
  id            uuid pk
  sport_id      fk -> sports
  external_id   text               -- MLB StatsAPI team id
  name          text               -- 'New York Yankees'
  abbreviation  text               -- 'NYY'
  logo_url      text null
  unique (sport_id, external_id)

games
  id            uuid pk
  sport_id      fk -> sports
  external_id   text               -- MLB gamePk
  home_team_id  fk -> teams
  away_team_id  fk -> teams
  start_time    timestamptz
  status        text               -- 'scheduled' | 'live' | 'final' | 'postponed'
  winner_team_id fk -> teams null  -- set when final
  unique (sport_id, external_id)

leagues
  id            uuid pk
  name          text
  invite_code   text unique
  created_by    fk -> auth.users
  created_at    timestamptz

league_members
  league_id     fk -> leagues
  user_id       fk -> auth.users
  joined_at     timestamptz
  primary key (league_id, user_id)

picks
  id            uuid pk
  user_id       fk -> auth.users
  game_id       fk -> games
  picked_team_id fk -> teams
  created_at    timestamptz
  unique (user_id, game_id)        -- one pick per user per game
```

**Points are derived, never stored:** a pick is correct when
`game.winner_team_id == picks.picked_team_id` and `game.status = 'final'`.
This avoids stale/duplicated score state. Standings come from a SQL view (§5.3).

---

## 5. The Three Engines (isolated, independently testable)

### 5.1 Sync Engine
- Fetches MLB schedule + results, **upserts** `teams` and `games` by `external_id`.
- **Idempotent:** re-running never creates duplicates or corrupts state.
- Runs on a schedule: e.g. a few times daily for schedule, more frequently in the
  evening to capture finals. Postponed games update `status`; rows are never deleted.
- Each sport implements a small **adapter** interface:
  `fetchSchedule(date) -> NormalizedGame[]` and `fetchResults(date) -> Result[]`.
  Adding NFL later = one new adapter + one `sports` row. No core rewrites.

### 5.2 Pick Service
- Validates and stores a user's pick for a game.
- **Enforces the lock:** rejects any insert/update once `now >= game.start_time`
  (enforced in DB via RLS/policy + a check, not just client-side).
- One pick per `(user_id, game_id)`; updating before lock is allowed.

### 5.3 Scoring / Leaderboard
- A SQL **view** computes per-user points within a league from `picks` + final `games`.
- Leaderboard = members ranked by total correct picks (tie-break: pick %, then name).
- No background scoring job needed — it's derived on read.

---

## 6. Screens (v1)

- **Auth** — sign in / sign up (Supabase Auth).
- **Today** — today's MLB games; pick a winner per game; locked games show your pick + result.
- **Leaderboard** — standings within the selected league.
- **Leagues** — create a league, join via invite code, switch active league.

---

## 7. Security & Error Handling

- **RLS** on all user tables: users read leagues they belong to; can only write their own picks.
- **Pick lock** enforced server-side (policy + start-time check), not just in the UI.
- **Sync idempotency** via unique `external_id` upserts; partial failures are safe to retry.
- **Missing / postponed games:** represented by `status`, never hard-deleted; picks on a
  postponed game simply don't score until/unless it resolves.
- **Data-source outages:** sync failures are logged and retried on the next run; the app
  degrades to showing the last-known schedule.

---

## 8. Deferred (post-v1)

- Confidence points (rank conviction 1–N) — likely the very next feature.
- Score / prop predictions.
- NFL / NBA / NHL adapters (architecture already supports them).
- Trash talk / comments, reactions.
- Push / email notifications ("don't forget to pick!").
- Season-long awards, weekly recaps.

---

## 9. Open Questions

- Cron host: Supabase pg_cron vs Vercel Cron (decide during implementation).
- Exact sync cadence for capturing finals promptly without hammering the API.
- Whether v1 ships with a single default league or requires creating one on first run.
