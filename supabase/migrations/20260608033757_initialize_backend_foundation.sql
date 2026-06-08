create extension if not exists pgcrypto with schema extensions;

create schema if not exists app_private;
revoke all on schema app_private from public;
revoke all on all tables in schema app_private from public;
revoke all on all functions in schema app_private from public;

create or replace function public.set_current_timestamp_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create or replace function app_private.generate_invite_code()
returns text
language plpgsql
security definer
set search_path = extensions, pg_temp
as $$
begin
  return upper(substring(replace(extensions.gen_random_uuid()::text, '-', '') from 1 for 8));
end;
$$;

create table public.sports (
  id uuid primary key default extensions.gen_random_uuid(),
  key text not null unique,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.teams (
  id uuid primary key default extensions.gen_random_uuid(),
  sport_id uuid not null references public.sports(id) on delete cascade,
  external_id text not null,
  name text not null,
  abbreviation text,
  logo_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (sport_id, external_id)
);

create table public.games (
  id uuid primary key default extensions.gen_random_uuid(),
  sport_id uuid not null references public.sports(id) on delete cascade,
  external_id text not null,
  home_team_id uuid not null references public.teams(id) on delete restrict,
  away_team_id uuid not null references public.teams(id) on delete restrict,
  start_time timestamptz not null,
  status text not null default 'scheduled',
  home_score integer,
  away_score integer,
  winner_team_id uuid references public.teams(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (sport_id, external_id),
  check (home_team_id <> away_team_id),
  check (status in ('scheduled', 'live', 'final', 'postponed', 'cancelled')),
  check (
    winner_team_id is null
    or winner_team_id = home_team_id
    or winner_team_id = away_team_id
  )
);

create table public.leagues (
  id uuid primary key default extensions.gen_random_uuid(),
  name text not null,
  invite_code text not null unique default app_private.generate_invite_code(),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.league_members (
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default timezone('utc', now()),
  primary key (league_id, user_id)
);

create table public.picks (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  picked_team_id uuid not null references public.teams(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, game_id)
);

create index games_start_time_idx on public.games(start_time);
create index league_members_user_idx on public.league_members(user_id);
create index picks_game_idx on public.picks(game_id);
create index picks_user_idx on public.picks(user_id);

create or replace function app_private.is_league_member(target_league_id uuid, target_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select exists (
    select 1
    from public.league_members
    where league_id = target_league_id
      and user_id = coalesce(target_user_id, auth.uid())
  );
$$;

create or replace function app_private.is_game_open(target_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.games
    where id = target_game_id
      and start_time > now()
  );
$$;

create or replace function app_private.sync_league_creator_membership()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.league_members (league_id, user_id)
  values (new.id, new.created_by)
  on conflict do nothing;

  return new;
end;
$$;

create or replace function app_private.validate_pick_team()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1
    from public.games
    where id = new.game_id
      and (
        home_team_id = new.picked_team_id
        or away_team_id = new.picked_team_id
      )
  ) then
    raise exception 'picked_team_id must match the home or away team for the game';
  end if;

  return new;
end;
$$;

create trigger sports_set_updated_at
before update on public.sports
for each row
execute function public.set_current_timestamp_updated_at();

create trigger teams_set_updated_at
before update on public.teams
for each row
execute function public.set_current_timestamp_updated_at();

create trigger games_set_updated_at
before update on public.games
for each row
execute function public.set_current_timestamp_updated_at();

create trigger leagues_set_updated_at
before update on public.leagues
for each row
execute function public.set_current_timestamp_updated_at();

create trigger picks_set_updated_at
before update on public.picks
for each row
execute function public.set_current_timestamp_updated_at();

create trigger leagues_insert_creator_membership
after insert on public.leagues
for each row
execute function app_private.sync_league_creator_membership();

create trigger picks_validate_team
before insert or update on public.picks
for each row
execute function app_private.validate_pick_team();

alter table public.sports enable row level security;
alter table public.teams enable row level security;
alter table public.games enable row level security;
alter table public.leagues enable row level security;
alter table public.league_members enable row level security;
alter table public.picks enable row level security;

create policy "authenticated users can read sports"
on public.sports
for select
to authenticated
using (true);

create policy "authenticated users can read teams"
on public.teams
for select
to authenticated
using (true);

create policy "authenticated users can read games"
on public.games
for select
to authenticated
using (true);

create policy "members can read leagues"
on public.leagues
for select
to authenticated
using (app_private.is_league_member(id));

create policy "authenticated users can create leagues"
on public.leagues
for insert
to authenticated
with check (auth.uid() = created_by);

create policy "league creators can update leagues"
on public.leagues
for update
to authenticated
using (created_by = auth.uid())
with check (created_by = auth.uid());

create policy "league creators can delete leagues"
on public.leagues
for delete
to authenticated
using (created_by = auth.uid());

create policy "members can read league memberships"
on public.league_members
for select
to authenticated
using (app_private.is_league_member(league_id));

create policy "authenticated users can join themselves to leagues"
on public.league_members
for insert
to authenticated
with check (auth.uid() = user_id);

create policy "members can leave leagues and creators can remove members"
on public.league_members
for delete
to authenticated
using (
  auth.uid() = user_id
  or exists (
    select 1
    from public.leagues
    where leagues.id = league_members.league_id
      and leagues.created_by = auth.uid()
  )
);

create policy "users can read their own picks and final picks in shared leagues"
on public.picks
for select
to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1
    from public.games
    join public.league_members as current_user_membership
      on current_user_membership.user_id = auth.uid()
    join public.league_members as pick_owner_membership
      on pick_owner_membership.user_id = picks.user_id
     and pick_owner_membership.league_id = current_user_membership.league_id
    where games.id = picks.game_id
      and games.status = 'final'
  )
);

create policy "users can create their own picks before first pitch"
on public.picks
for insert
to authenticated
with check (
  user_id = auth.uid()
  and app_private.is_game_open(game_id)
);

create policy "users can update their own picks before first pitch"
on public.picks
for update
to authenticated
using (
  user_id = auth.uid()
  and app_private.is_game_open(game_id)
)
with check (
  user_id = auth.uid()
  and app_private.is_game_open(game_id)
);

create policy "users can delete their own picks before first pitch"
on public.picks
for delete
to authenticated
using (
  user_id = auth.uid()
  and app_private.is_game_open(game_id)
);

create or replace view public.league_leaderboard
with (security_invoker = true)
as
with league_totals as (
  select
    league_members.league_id,
    league_members.user_id,
    coalesce(
      sum(
        case
          when games.status = 'final' and picks.picked_team_id = games.winner_team_id then 1
          else 0
        end
      ),
      0
    )::integer as points,
    count(*) filter (where picks.id is not null and games.status = 'final')::integer as resolved_picks,
    count(*) filter (where picks.id is not null)::integer as total_picks
  from public.league_members
  left join public.picks
    on picks.user_id = league_members.user_id
  left join public.games
    on games.id = picks.game_id
  group by league_members.league_id, league_members.user_id
)
select
  league_id,
  user_id,
  points,
  resolved_picks,
  total_picks,
  case
    when resolved_picks = 0 then null
    else round((points::numeric / resolved_picks::numeric) * 100, 2)
  end as pick_pct,
  dense_rank() over (
    partition by league_id
    order by
      points desc,
      case
        when resolved_picks = 0 then null
        else round((points::numeric / resolved_picks::numeric) * 100, 2)
      end desc nulls last,
      user_id
  ) as rank
from league_totals;

grant usage on schema public to anon, authenticated;
grant select on public.sports, public.teams, public.games, public.league_leaderboard to authenticated;
grant select, insert, update, delete on public.leagues, public.league_members, public.picks to authenticated;
