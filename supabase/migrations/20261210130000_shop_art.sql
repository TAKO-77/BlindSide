-- Illustrated avatars (ids start with av:*) and table emblems (kind art).
alter table public.shop_items drop constraint shop_items_kind_check;
alter table public.shop_items add constraint shop_items_kind_check check (kind in ('av', 'back', 'chips', 'felt', 'win', 'art'));

insert into public.shop_items (id, kind, price) values
  ('av:*ninja', 'av', 1500),
  ('av:*astro', 'av', 2000),
  ('av:*pirate', 'av', 2500),
  ('av:*wizard', 'av', 2000),
  ('av:*vampire', 'av', 2000),
  ('av:*ghost', 'av', 1500),
  ('av:*cactus', 'av', 1500),
  ('av:*shark', 'av', 3000),
  ('av:*frog', 'av', 2500),
  ('av:*robo', 'av', 1500),
  ('av:*yeti', 'av', 2000),
  ('av:*jester', 'av', 3500),
  ('av:*dino', 'av', 2500),
  ('av:*samurai', 'av', 4000),
  ('art:dragon', 'art', 4000),
  ('art:compass', 'art', 2500),
  ('art:koi', 'art', 3500),
  ('art:kraken', 'art', 4500),
  ('art:sunmoon', 'art', 3000),
  ('art:ace', 'art', 2000),
  ('art:wave', 'art', 3000),
  ('art:skull', 'art', 5000);

create or replace function public.shop_equip(p_kind text, p_name text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid(); r public.profiles;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_kind not in ('back', 'chips', 'felt', 'win', 'art') then raise exception 'Unknown item type'; end if;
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
