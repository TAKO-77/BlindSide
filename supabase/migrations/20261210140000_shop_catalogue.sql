-- Second shop catalogue: rarities, bundles and a table slot instead of felt colour and emblem.

-- Anything bought from the first catalogue is paid back before it goes.
update public.profiles p
   set balance = p.balance + coalesce((select sum(i.price) from public.shop_items i where i.id = any (p.owned)), 0),
       avatar = case when ('av:' || p.avatar) = any (p.owned) then '🦊' else p.avatar end,
       owned = '{}', gear = '{}'::jsonb
 where cardinality(p.owned) > 0;

delete from public.shop_items;
alter table public.shop_items drop constraint shop_items_kind_check;
alter table public.shop_items add constraint shop_items_kind_check check (kind in ('av', 'back', 'chips', 'table', 'win'));
alter table public.shop_items
  add column rarity text not null check (rarity in ('common', 'rare', 'epic', 'legendary', 'mythic')),
  add column available boolean not null default true;

insert into public.shop_items (id, kind, price, rarity) values
  ('av:*king', 'av', 7000, 'legendary'),
  ('av:*shadow', 'av', 3500, 'epic'),
  ('av:*wolf', 'av', 7000, 'legendary'),
  ('av:*cyber', 'av', 3500, 'epic'),
  ('av:*million', 'av', 1800, 'rare'),
  ('av:*reaper', 'av', 12000, 'mythic'),
  ('av:*emerald', 'av', 3500, 'epic'),
  ('back:royal', 'back', 7000, 'legendary'),
  ('back:blood', 'back', 1800, 'rare'),
  ('back:cyber', 'back', 3500, 'epic'),
  ('back:fortune', 'back', 3500, 'epic'),
  ('back:emerald', 'back', 1800, 'rare'),
  ('back:diamond', 'back', 12000, 'mythic'),
  ('chips:royal', 'chips', 7000, 'legendary'),
  ('chips:skull', 'chips', 3500, 'epic'),
  ('chips:neon', 'chips', 3500, 'epic'),
  ('chips:emerald', 'chips', 1800, 'rare'),
  ('chips:diamond', 'chips', 12000, 'mythic'),
  ('chips:galaxy', 'chips', 7000, 'legendary'),
  ('table:royal', 'table', 7000, 'legendary'),
  ('table:cyber', 'table', 3500, 'epic'),
  ('table:velvet', 'table', 1800, 'rare'),
  ('table:atlantis', 'table', 12000, 'mythic'),
  ('table:inferno', 'table', 12000, 'mythic'),
  ('table:emerald', 'table', 7000, 'legendary'),
  ('win:jackpot', 'win', 1800, 'rare'),
  ('win:thunder', 'win', 3500, 'epic'),
  ('win:inferno', 'win', 3500, 'epic'),
  ('win:mystic', 'win', 7000, 'legendary'),
  ('win:diamond', 'win', 7000, 'legendary'),
  ('win:king', 'win', 12000, 'mythic');

create table public.shop_bundles (
  id text primary key,
  items text[] not null
);
alter table public.shop_bundles enable row level security;
revoke all on public.shop_bundles from anon, authenticated;

insert into public.shop_bundles (id, items) values
  ('set:royal', array['av:*king', 'back:royal', 'chips:royal', 'table:royal', 'win:king']),
  ('set:underworld', array['av:*reaper', 'back:fortune', 'chips:skull', 'table:inferno', 'win:inferno']),
  ('set:cyber', array['av:*cyber', 'back:cyber', 'chips:neon', 'table:cyber', 'win:thunder']),
  ('set:emerald', array['av:*emerald', 'back:emerald', 'chips:emerald', 'table:emerald', 'win:mystic']);

create or replace function public.shop_buy(p_item text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); it public.shop_items; r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select * into it from public.shop_items where id = p_item and available;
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

-- A bundle costs 80% of the items the player doesn't own yet.
create or replace function public.shop_buy_bundle(p_bundle text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); b public.shop_bundles; r public.profiles; missing text[]; cost bigint;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select * into b from public.shop_bundles where id = p_bundle;
  if not found then raise exception 'That collection is not in the shop.'; end if;
  select * into r from public.profiles where id = uid for update;
  if not found then raise exception 'Profile not found'; end if;
  select array_agg(i.id), floor(sum(i.price) * 0.8)::bigint into missing, cost
    from public.shop_items i where i.id = any (b.items) and i.available and not i.id = any (r.owned);
  if missing is null then
    if b.items <@ r.owned then raise exception 'You already own that collection.'; end if;
    raise exception 'That collection is not in the shop.';
  end if;
  if r.balance - cost < 10000 then
    raise exception 'You can only spend winnings: chips above 10,000.';
  end if;
  update public.profiles
     set balance = balance - cost, owned = owned || missing, updated_at = now()
   where id = uid returning * into r;
  return r;
end;
$$;
revoke execute on function public.shop_buy_bundle(text) from public, anon;
grant execute on function public.shop_buy_bundle(text) to authenticated;

create or replace function public.shop_equip(p_kind text, p_name text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_kind not in ('back', 'chips', 'table', 'win') then raise exception 'Unknown item type'; end if;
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
