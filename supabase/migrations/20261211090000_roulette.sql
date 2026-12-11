-- Roulette joins poker, blackjack and French Bank in the profile stats.
create or replace function public.stats_add(p_uid uuid, p_game text, p_stats jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare cur jsonb; k text; v jsonb;
begin
  if p_game not in ('poker', 'blackjack', 'banca', 'roulette') then raise exception 'Unknown game'; end if;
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
