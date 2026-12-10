-- Shop: cosmetic items bought with practice chips. Only chips above the 10,000 starting balance
-- (the player's profit) can be spent, so the free refill can't pay for anything.
create table public.shop_items (
  id text primary key,
  kind text not null check (kind in ('av', 'back', 'chips', 'felt', 'win')),
  price bigint not null check (price > 0)
);
alter table public.shop_items enable row level security;
revoke all on public.shop_items from anon, authenticated;

insert into public.shop_items (id, kind, price) values
  ('av:🦈', 'av', 600), ('av:🐧', 'av', 600), ('av:🦋', 'av', 800), ('av:🐝', 'av', 800),
  ('av:🦅', 'av', 1000), ('av:🐉', 'av', 1500), ('av:🤖', 'av', 1500), ('av:👽', 'av', 1500),
  ('av:🚀', 'av', 2000), ('av:🔥', 'av', 2000), ('av:💎', 'av', 3000), ('av:👑', 'av', 4000),
  ('back:blue', 'back', 1000), ('back:black', 'back', 1500), ('back:green', 'back', 1500),
  ('back:gold', 'back', 3000), ('back:neon', 'back', 4000), ('back:galaxy', 'back', 5000),
  ('chips:pastel', 'chips', 1500), ('chips:ocean', 'chips', 2000), ('chips:mono', 'chips', 2000),
  ('chips:gold', 'chips', 4000), ('chips:neon', 'chips', 5000),
  ('felt:blue', 'felt', 1000), ('felt:red', 'felt', 1000), ('felt:purple', 'felt', 1500),
  ('felt:black', 'felt', 2000), ('felt:sand', 'felt', 2000),
  ('win:glow', 'win', 2000), ('win:confetti', 'win', 3000), ('win:coins', 'win', 4000), ('win:fireworks', 'win', 6000);

-- owned: item ids bought. gear: what is in use, {back, chips, felt, win} -> item name.
-- Neither column is writable by players; they change only through the functions below.
alter table public.profiles
  add column owned text[] not null default '{}',
  add column gear jsonb not null default '{}'::jsonb;

-- Players still set their avatar directly, but a shop avatar must be owned first.
create or replace function public.profiles_avatar_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.avatar is distinct from old.avatar
     and not new.avatar = any (array['🦊','🐼','🐯','🦁','🐸','🐙','🦉','🐺','🐻','🐨','🐵','🦄','🐲','🤠','😎','🃏'])
     and not ('av:' || new.avatar) = any (new.owned) then
    raise exception 'Buy that avatar in the shop first.';
  end if;
  return new;
end;
$$;
create trigger profiles_avatar_check before update of avatar on public.profiles
  for each row execute function public.profiles_avatar_check();

create or replace function public.shop_buy(p_item text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); it public.shop_items; r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select * into it from public.shop_items where id = p_item;
  if not found then raise exception 'That item is not in the shop.'; end if;
  select * into r from public.profiles where id = uid for update;
  if not found then raise exception 'Profile not found'; end if;
  if p_item = any (r.owned) then raise exception 'You already own that item.'; end if;
  if r.balance - it.price < 10000 then
    raise exception 'You can only spend winnings: chips above 10,000.';
  end if;
  update public.profiles
     set balance = balance - it.price, owned = array_append(owned, p_item), updated_at = now()
   where id = uid returning * into r;
  return r;
end;
$$;

-- Puts an owned item in use. A null name goes back to the free default.
create or replace function public.shop_equip(p_kind text, p_name text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_kind not in ('back', 'chips', 'felt', 'win') then raise exception 'Unknown item type'; end if;
  if p_name is null then
    update public.profiles set gear = gear - p_kind, updated_at = now() where id = uid returning * into r;
  else
    update public.profiles set gear = jsonb_set(gear, array[p_kind], to_jsonb(p_name)), updated_at = now()
     where id = uid and (p_kind || ':' || p_name) = any (owned) returning * into r;
    if not found then raise exception 'Buy that item in the shop first.'; end if;
  end if;
  return r;
end;
$$;

revoke execute on function public.shop_buy(text) from public, anon;
revoke execute on function public.shop_equip(text, text) from public, anon;
grant execute on function public.shop_buy(text) to authenticated;
grant execute on function public.shop_equip(text, text) to authenticated;

-- Chips left at a table are not in the wallet, so a refill while seated would turn them into
-- spendable winnings on cash out. Refill only with no seat in any online room.
create or replace function public.wallet_refill()
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if exists (
    select 1 from public.room_secrets s, jsonb_each_text(coalesce(s.data -> 'uids', '{}'::jsonb)) u
     where u.value = uid::text and s.tokens ? u.key
  ) then
    raise exception 'Leave your online tables first.';
  end if;
  update public.profiles
     set balance = 10000,
         stats = jsonb_set(stats, '{refills}', to_jsonb(coalesce((stats ->> 'refills')::int, 0) + 1)),
         updated_at = now()
   where id = uid and balance < 100;
  select * into r from public.profiles where id = uid;
  return r;
end;
$$;
