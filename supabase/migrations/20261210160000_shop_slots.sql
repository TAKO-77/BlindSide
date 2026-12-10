-- More cosmetic slots: card faces, avatar frames, titles, emote packs, bet effects, dealers, sound packs.
alter table public.shop_items drop constraint shop_items_kind_check;
alter table public.shop_items add constraint shop_items_kind_check check (kind in
  ('av', 'back', 'chips', 'table', 'win', 'face', 'frame', 'title', 'emote', 'bet', 'dealer', 'sound'));

insert into public.shop_items (id, kind, price, rarity) values
  ('face:neon', 'face', 1800, 'rare'),
  ('face:cyber', 'face', 3500, 'epic'),
  ('face:underworld', 'face', 3500, 'epic'),
  ('face:royal', 'face', 7000, 'legendary'),
  ('frame:emerald', 'frame', 1800, 'rare'),
  ('frame:electric', 'frame', 3500, 'epic'),
  ('frame:fire', 'frame', 3500, 'epic'),
  ('frame:gold', 'frame', 7000, 'legendary'),
  ('title:shark', 'title', 1800, 'rare'),
  ('title:bluff', 'title', 1800, 'rare'),
  ('title:gem', 'title', 1800, 'rare'),
  ('title:roller', 'title', 3500, 'epic'),
  ('title:netrunner', 'title', 3500, 'epic'),
  ('title:reaper', 'title', 3500, 'epic'),
  ('title:royalty', 'title', 7000, 'legendary'),
  ('emote:casino', 'emote', 1800, 'rare'),
  ('emote:cyber', 'emote', 3500, 'epic'),
  ('emote:underworld', 'emote', 3500, 'epic'),
  ('emote:royal', 'emote', 7000, 'legendary'),
  ('bet:shock', 'bet', 1800, 'rare'),
  ('bet:bolt', 'bet', 3500, 'epic'),
  ('bet:burn', 'bet', 3500, 'epic'),
  ('bet:crown', 'bet', 7000, 'legendary'),
  ('dealer:cyber', 'dealer', 3500, 'epic'),
  ('dealer:reaper', 'dealer', 7000, 'legendary'),
  ('dealer:king', 'dealer', 12000, 'mythic'),
  ('sound:jazz', 'sound', 1800, 'rare'),
  ('sound:lofi', 'sound', 1800, 'rare'),
  ('sound:synth', 'sound', 3500, 'epic'),
  ('sound:crypt', 'sound', 3500, 'epic');

update public.shop_bundles set items = items || array['face:royal', 'frame:gold', 'title:royalty', 'emote:royal', 'bet:crown', 'dealer:king', 'sound:jazz']
 where id = 'set:royal';
update public.shop_bundles set items = items || array['face:underworld', 'frame:fire', 'title:reaper', 'emote:underworld', 'bet:burn', 'dealer:reaper', 'sound:crypt']
 where id = 'set:underworld';
update public.shop_bundles set items = items || array['face:cyber', 'frame:electric', 'title:netrunner', 'emote:cyber', 'bet:bolt', 'dealer:cyber', 'sound:synth']
 where id = 'set:cyber';
update public.shop_bundles set items = items || array['frame:emerald', 'title:gem', 'bet:shock', 'sound:lofi']
 where id = 'set:emerald';

create or replace function public.shop_equip(p_kind text, p_name text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_kind not in ('back', 'chips', 'table', 'win', 'face', 'frame', 'title', 'emote', 'bet', 'dealer', 'sound') then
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
