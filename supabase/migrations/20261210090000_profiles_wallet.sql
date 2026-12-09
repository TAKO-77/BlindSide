-- Player accounts: one profile per auth user, with the shared wallet and lifetime stats.
-- Accounts are created by the Edge Function (username + password, no email), never by the client.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,16}$'),
  avatar text not null default '🦊' check (char_length(avatar) between 1 and 8),
  color text not null default '#d8323a' check (color ~ '^#[0-9a-f]{6}$'),
  balance bigint not null default 10000 check (balance >= 0),
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));

alter table public.profiles enable row level security;
create policy "Players read their own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "Players edit their own avatar" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- The balance and stats only change through the functions below.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (avatar, color) on public.profiles to authenticated;

-- Adds numbers into stats->game. Keys starting with "best" keep the maximum instead.
create or replace function public.stats_add(p_uid uuid, p_game text, p_stats jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare cur jsonb; k text; v jsonb;
begin
  if p_game not in ('poker', 'blackjack') then raise exception 'Unknown game'; end if;
  select coalesce(stats -> p_game, '{}'::jsonb) into cur from public.profiles where id = p_uid for update;
  if not found then return; end if;
  for k, v in select * from jsonb_each(coalesce(p_stats, '{}'::jsonb)) loop
    continue when jsonb_typeof(v) <> 'number'
      or k not in ('hands', 'won', 'lost', 'push', 'blackjacks', 'net', 'best');
    if k = 'best' then
      cur := jsonb_set(cur, array[k], to_jsonb(greatest(coalesce((cur ->> k)::numeric, 0), (v #>> '{}')::numeric)));
    else
      cur := jsonb_set(cur, array[k], to_jsonb(coalesce((cur ->> k)::numeric, 0) + (v #>> '{}')::numeric));
    end if;
  end loop;
  update public.profiles set stats = jsonb_set(stats, array[p_game], cur), updated_at = now() where id = p_uid;
end;
$$;

-- Online tables: take a buy-in (false if the wallet is short) and pay chips back.
create or replace function public.wallet_take(p_uid uuid, p_amount bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_amount <= 0 then return false; end if;
  update public.profiles set balance = balance - p_amount, updated_at = now()
   where id = p_uid and balance >= p_amount;
  return found;
end;
$$;

create or replace function public.wallet_give(p_uid uuid, p_amount bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set balance = balance + greatest(p_amount, 0), updated_at = now() where id = p_uid;
$$;

-- Games played on the device (practice poker, solo blackjack) report their result here.
create or replace function public.wallet_apply(p_game text, p_delta bigint, p_stats jsonb)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if abs(p_delta) > 10000000 then raise exception 'Amount out of range'; end if;
  perform public.stats_add(uid, p_game, p_stats);
  update public.profiles set balance = greatest(0, balance + p_delta), updated_at = now()
   where id = uid returning * into r;
  return r;
end;
$$;

-- A free top-up back to 10,000 once the wallet can't cover the smallest bet.
create or replace function public.wallet_refill()
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  update public.profiles
     set balance = 10000,
         stats = jsonb_set(stats, '{refills}', to_jsonb(coalesce((stats ->> 'refills')::int, 0) + 1)),
         updated_at = now()
   where id = uid and balance < 100;
  select * into r from public.profiles where id = uid;
  return r;
end;
$$;

revoke execute on function public.stats_add(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.wallet_take(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.wallet_give(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.wallet_apply(text, bigint, jsonb) from public, anon;
revoke execute on function public.wallet_refill() from public, anon;
grant execute on function public.stats_add(uuid, text, jsonb) to service_role;
grant execute on function public.wallet_take(uuid, bigint) to service_role;
grant execute on function public.wallet_give(uuid, bigint) to service_role;
grant execute on function public.wallet_apply(text, bigint, jsonb) to authenticated;
grant execute on function public.wallet_refill() to authenticated;

-- Room secrets get a free-form column for game-specific data (seat owners, the dealer's hole card...).
alter table public.room_secrets add column data jsonb not null default '{}'::jsonb;

create or replace function public.load_room(p_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'state', r.state,
    'version', r.version,
    'secret', s.data || jsonb_build_object('deck', s.deck, 'holes', s.holes, 'tokens', s.tokens)
  )
  from public.rooms r join public.room_secrets s on s.room_id = r.id
  where r.id = p_id;
$$;

create or replace function public.save_room(p_id text, p_version integer, p_state jsonb, p_secret jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  update public.rooms
     set state = p_state || jsonb_build_object('rev', p_version + 1), version = version + 1, updated_at = now()
   where id = p_id and version = p_version;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  update public.room_secrets
     set deck = p_secret->'deck', holes = p_secret->'holes', tokens = p_secret->'tokens',
         data = p_secret - 'deck' - 'holes' - 'tokens'
   where room_id = p_id;
  return true;
end;
$$;
