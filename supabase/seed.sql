insert into public.sports (key, name, active)
values ('mlb', 'MLB', true)
on conflict (key) do update
set
  name = excluded.name,
  active = excluded.active,
  updated_at = timezone('utc', now());
