-- Offline games follow the account: each one is copied here and belongs to one device at a time.
create table public.solo_games (
  uid uuid not null references auth.users(id) on delete cascade,
  game text not null check (game in ('poker', 'blackjack', 'banca', 'roulette')),
  data jsonb,
  open boolean not null default false,
  dev text not null,
  updated_at timestamptz not null default now(),
  primary key (uid, game)
);

-- No policies: the table is reached only through the two functions below.
alter table public.solo_games enable row level security;
revoke all on public.solo_games from anon, authenticated;

-- Saves a game. Refused (false) once another device has taken it over.
create or replace function public.solo_put(p_dev text, p_game text, p_data jsonb, p_open boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := auth.uid(); n integer;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if coalesce(length(p_dev), 0) not between 8 and 40 then raise exception 'Bad device'; end if;
  if octet_length(coalesce(p_data::text, '')) > 100000 then raise exception 'Game too large'; end if;
  insert into public.solo_games as g (uid, game, data, open, dev)
  values (me, p_game, p_data, coalesce(p_open, false), p_dev)
  on conflict (uid, game) do update
    set data = excluded.data, open = excluded.open, updated_at = now()
    where g.dev = excluded.dev;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- Lists the account's games; "moved" marks those last held by another device. The ones named in
-- p_claim become this device's.
create or replace function public.solo_take(p_dev text, p_claim text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := auth.uid(); r jsonb;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if coalesce(length(p_dev), 0) not between 8 and 40 then raise exception 'Bad device'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('game', g.game, 'data', g.data, 'open', g.open,
           'moved', g.dev <> p_dev, 'at', g.updated_at)), '[]'::jsonb)
    into r
    from (select * from public.solo_games where uid = me for update) g;
  update public.solo_games set dev = p_dev where uid = me and dev <> p_dev and game = any(p_claim);
  return r;
end;
$$;

revoke execute on function public.solo_put(text, text, jsonb, boolean) from public, anon;
revoke execute on function public.solo_take(text, text[]) from public, anon;
grant execute on function public.solo_put(text, text, jsonb, boolean) to authenticated;
grant execute on function public.solo_take(text, text[]) to authenticated;
