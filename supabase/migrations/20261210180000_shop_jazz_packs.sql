-- The sound packs become five Jazz & Blues ones. Anyone who bought an earlier pack gets the chips back.
update public.profiles p
   set balance = p.balance + coalesce((select sum(i.price) from public.shop_items i where i.kind = 'sound' and i.id = any (p.owned)), 0),
       owned = array(select o from unnest(p.owned) o where o not like 'sound:%'),
       gear = p.gear - 'sound',
       updated_at = now()
 where p.gear ? 'sound' or exists (select 1 from unnest(p.owned) o where o like 'sound:%');

update public.shop_bundles set items = array(select i from unnest(items) i where i not like 'sound:%');

delete from public.shop_items where kind = 'sound';

insert into public.shop_items (id, kind, price, rarity) values
  ('sound:smoky_blues', 'sound', 1800, 'rare'),
  ('sound:midnight_speakeasy', 'sound', 3500, 'epic'),
  ('sound:noir_sax', 'sound', 7000, 'legendary'),
  ('sound:monte_carlo_vip', 'sound', 12000, 'mythic');

update public.shop_bundles set items = array_append(items, 'sound:smoky_blues') where id = 'set:emerald';
update public.shop_bundles set items = array_append(items, 'sound:midnight_speakeasy') where id = 'set:cyber';
update public.shop_bundles set items = array_append(items, 'sound:noir_sax') where id = 'set:underworld';
update public.shop_bundles set items = array_append(items, 'sound:monte_carlo_vip') where id = 'set:royal';
