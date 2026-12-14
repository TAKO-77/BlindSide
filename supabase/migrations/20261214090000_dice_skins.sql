-- French Bank cosmetics: dice and dice cup skins. Only the player who owns them sees them.
alter table public.shop_items drop constraint shop_items_kind_check;
alter table public.shop_items add constraint shop_items_kind_check check (kind in
  ('av', 'back', 'chips', 'table', 'win', 'face', 'frame', 'title', 'emote', 'bet', 'dealer', 'sound', 'dice', 'cup'));

insert into public.shop_items (id, kind, price, rarity) values
  ('dice:emerald', 'dice', 1800, 'rare'),
  ('dice:cyber', 'dice', 3500, 'epic'),
  ('dice:underworld', 'dice', 3500, 'epic'),
  ('dice:royal', 'dice', 7000, 'legendary'),
  ('cup:emerald', 'cup', 1800, 'rare'),
  ('cup:cyber', 'cup', 3500, 'epic'),
  ('cup:underworld', 'cup', 3500, 'epic'),
  ('cup:royal', 'cup', 7000, 'legendary');

update public.shop_bundles set items = items || array['dice:royal', 'cup:royal'] where id = 'set:royal';
update public.shop_bundles set items = items || array['dice:underworld', 'cup:underworld'] where id = 'set:underworld';
update public.shop_bundles set items = items || array['dice:cyber', 'cup:cyber'] where id = 'set:cyber';
update public.shop_bundles set items = items || array['dice:emerald', 'cup:emerald'] where id = 'set:emerald';

create or replace function public.shop_equip(p_kind text, p_name text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_kind not in ('back', 'chips', 'table', 'win', 'face', 'frame', 'title', 'emote', 'bet', 'sound', 'dice', 'cup') then
    raise exception 'Unknown item type';
  end if;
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
