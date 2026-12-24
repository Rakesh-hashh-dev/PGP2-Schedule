-- ORDER MATTERS. Run this only AFTER:
--   1. 20261224141000_private_config_history.sql is applied, and
--   2. the new frontend (including api/calendar.js) is live.
-- The older calendar feed and admin history read system_config directly and
-- break if this runs first. Signed-out visitors can no longer read settings.
begin;

do $$
declare
  history jsonb;
  missing integer;
begin
  select flags->'configHistory' into history from public.system_config where id = 'global' for update;
  if history is null then
    return;
  end if;
  if jsonb_typeof(history) <> 'array' then
    raise exception 'flags.configHistory is not a list; nothing removed';
  end if;

  select count(*) into missing
  from jsonb_array_elements(history) e
  where not exists (
    select 1 from public.admin_config_history h
    where h.saved_at is not distinct from (case
        when e->>'timestamp' ~ '^\d{4}-\d{2}-\d{2}[T ]' then (e->>'timestamp')::timestamptz
        when e->>'timestamp' ~ '^\d{12,14}$' then to_timestamp((e->>'timestamp')::bigint / 1000.0)
      end)
      and h.author is not distinct from e->>'author'
      and h.flags = coalesce(e->'flags', 'null'::jsonb)
  );
  if missing > 0 then
    raise exception '% configHistory entries are not in admin_config_history; nothing removed', missing;
  end if;

  update public.system_config set flags = flags - 'configHistory' where id = 'global';
end;
$$;

do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'system_config' and policyname = 'Public can read system_config') then
    alter policy "Public can read system_config" on public.system_config to authenticated;
    alter policy "Public can read system_config" on public.system_config rename to "Signed-in users read system_config";
  end if;
end;
$$;
revoke all on public.system_config from anon;

commit;
