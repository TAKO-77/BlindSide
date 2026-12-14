-- Collections become six matching sets, each with its own discount on the pieces still missing.
alter table public.shop_bundles add column discount int not null default 25 check (discount between 0 and 90);

update public.shop_items set rarity = 'rare', price = 1800 where id = 'av:*emerald';
update public.shop_items set rarity = 'rare', price = 1800 where id = 'table:emerald';
update public.shop_items set rarity = 'epic', price = 3500 where id = 'table:inferno';
update public.shop_items set rarity = 'legendary', price = 7000 where id = 'win:king';
update public.shop_items set rarity = 'mythic', price = 12000 where id = 'win:diamond';

insert into public.shop_items (id, kind, price, rarity) values
  ('av:*diamond', 'av', 12000, 'mythic'),
  ('face:emerald', 'face', 1800, 'rare'),
  ('face:velvet', 'face', 1800, 'rare'),
  ('face:diamond', 'face', 12000, 'mythic'),
  ('back:velvet', 'back', 1800, 'rare'),
  ('chips:velvet', 'chips', 1800, 'rare'),
  ('table:platinum', 'table', 12000, 'mythic'),
  ('dice:velvet', 'dice', 1800, 'rare'),
  ('cup:velvet', 'cup', 1800, 'rare'),
  ('dice:diamond', 'dice', 12000, 'mythic'),
  ('cup:diamond', 'cup', 12000, 'mythic'),
  ('frame:velvet', 'frame', 1800, 'rare'),
  ('frame:diamond', 'frame', 12000, 'mythic'),
  ('win:emerald', 'win', 1800, 'rare'),
  ('title:highroller', 'title', 1800, 'rare'),
  ('title:grandvip', 'title', 12000, 'mythic');

delete from public.shop_bundles;
insert into public.shop_bundles (id, discount, items) values
  ('set:emerald', 25, array['av:*emerald', 'back:emerald', 'face:emerald', 'chips:emerald', 'table:emerald', 'dice:emerald', 'cup:emerald', 'frame:emerald', 'win:emerald', 'title:highroller', 'sound:smoky_blues']),
  ('set:velvet', 25, array['av:*million', 'back:velvet', 'face:velvet', 'chips:velvet', 'table:velvet', 'dice:velvet', 'cup:velvet', 'frame:velvet', 'win:jackpot', 'title:bluff', 'emote:casino', 'sound:velvet_lounge']),
  ('set:cyber', 25, array['av:*cyber', 'back:cyber', 'face:cyber', 'chips:neon', 'table:cyber', 'dice:cyber', 'cup:cyber', 'frame:electric', 'win:thunder', 'bet:bolt', 'title:netrunner', 'emote:cyber']),
  ('set:underworld', 25, array['av:*shadow', 'back:fortune', 'face:underworld', 'chips:skull', 'table:inferno', 'dice:underworld', 'cup:underworld', 'frame:fire', 'win:inferno', 'bet:burn', 'title:reaper', 'emote:underworld']),
  ('set:royal', 30, array['av:*king', 'back:royal', 'face:royal', 'chips:royal', 'table:royal', 'dice:royal', 'cup:royal', 'frame:gold', 'win:king', 'bet:crown', 'title:royalty', 'emote:royal']),
  ('set:diamond', 30, array['av:*diamond', 'back:diamond', 'face:diamond', 'chips:diamond', 'table:platinum', 'dice:diamond', 'cup:diamond', 'frame:diamond', 'win:diamond', 'title:grandvip', 'sound:monte_carlo_vip']);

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
  -- Rounds down, like the page.
  select array_agg(i.id), floor(sum(i.price) * (100 - b.discount) / 100.0)::bigint into missing, cost
    from public.shop_items i where i.id = any (b.items) and i.available and not i.id = any (r.owned);
  if missing is null then
    if exists (select 1 from public.shop_items i where i.id = any (b.items) and not i.id = any (r.owned)) then
      raise exception 'That collection is not in the shop.';
    end if;
    raise exception 'You already own that collection.';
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
