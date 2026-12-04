-- 2026-12-04 audit #9: dispatch-scheduled-pushes removed fired broadcasts by
-- reading the whole `flags` object, editing it in Deno and writing it back.
-- Anything written in between (e.g. an admin publishing a classOverrides
-- cancellation) was silently overwritten — a class could be un-cancelled.
-- Even dequeue_scheduled_pushes(remaining) replaced the list with a stale copy,
-- dropping pushes scheduled during the run.
--
-- This RPC removes only the fired items, by id, inside one UPDATE: the row lock
-- serialises it against concurrent writers and nothing else in `flags` is touched.

create or replace function public.dequeue_scheduled_items(p_queue text, p_ids text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_queue not in ('scheduledPushes', 'scheduledBroadcasts') then
    raise exception 'unknown queue %', p_queue;
  end if;
  update system_config
     set flags = jsonb_set(
           coalesce(flags, '{}'::jsonb),
           array[p_queue],
           coalesce((
             select jsonb_agg(item)
               from jsonb_array_elements(coalesce(flags -> p_queue, '[]'::jsonb)) as item
              where item ->> 'id' is null or not (item ->> 'id' = any (p_ids))
           ), '[]'::jsonb)
         ),
         updated_at = now()
   where id = 'global';
end;
$$;

revoke all on function public.dequeue_scheduled_items(text, text[]) from public, anon, authenticated;
grant execute on function public.dequeue_scheduled_items(text, text[]) to service_role;
