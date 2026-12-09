-- Public table state: everyone at the table reads it and gets realtime updates.
create table public.rooms (
  id text primary key,
  state jsonb not null,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rooms_updated_at_idx on public.rooms (updated_at);

-- Secrets: deck, hole cards and player tokens. No policies, so only the service role (Edge Function) can touch it.
create table public.room_secrets (
  room_id text primary key references public.rooms(id) on delete cascade,
  deck jsonb not null default '[]'::jsonb,
  holes jsonb not null default '{}'::jsonb,
  tokens jsonb not null default '{}'::jsonb
);

alter table public.rooms enable row level security;
alter table public.room_secrets enable row level security;

create policy "Anyone can read room state" on public.rooms
  for select to anon, authenticated using (true);

revoke insert, update, delete on public.rooms from anon, authenticated;
revoke all on public.room_secrets from anon, authenticated;

-- Atomic read of state + secrets in one snapshot.
create or replace function public.load_room(p_id text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'state', r.state,
    'version', r.version,
    'secret', jsonb_build_object('deck', s.deck, 'holes', s.holes, 'tokens', s.tokens)
  )
  from public.rooms r join public.room_secrets s on s.room_id = r.id
  where r.id = p_id;
$$;

-- Atomic optimistic save: only succeeds if nobody else saved since p_version.
-- Each saved state is stamped with a revision so clients can drop stale updates.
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
     set deck = p_secret->'deck', holes = p_secret->'holes', tokens = p_secret->'tokens'
   where room_id = p_id;
  return true;
end;
$$;

revoke execute on function public.load_room(text) from public, anon, authenticated;
revoke execute on function public.save_room(text, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.load_room(text) to service_role;
grant execute on function public.save_room(text, integer, jsonb, jsonb) to service_role;

alter publication supabase_realtime add table public.rooms;
