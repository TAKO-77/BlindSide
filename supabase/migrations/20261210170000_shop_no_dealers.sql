-- Dealers leave the shop. Anyone who bought one gets the chips back.
update public.profiles p
   set balance = p.balance + coalesce((select sum(i.price) from public.shop_items i where i.kind = 'dealer' and i.id = any (p.owned)), 0),
       owned = array(select o from unnest(p.owned) o where o not like 'dealer:%'),
       gear = p.gear - 'dealer',
       updated_at = now()
 where p.gear ? 'dealer' or exists (select 1 from unnest(p.owned) o where o like 'dealer:%');

update public.shop_bundles set items = array(select i from unnest(items) i where i not like 'dealer:%');

delete from public.shop_items where kind = 'dealer';
