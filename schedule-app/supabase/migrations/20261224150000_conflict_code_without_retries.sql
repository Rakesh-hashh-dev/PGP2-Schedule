-- "Someone else saved first" was raised as SQLSTATE 40001. PostgREST 14 takes
-- that as a temporary failure and retries the call forever, even after the
-- browser gives up. PT409 returns HTTP 409 once, with the same message.
--
-- Only the code changes: each function keeps its body, owner and grants.
-- Safe to run again; a function that was already changed is skipped.
do $$
declare
  fn regprocedure;
  def text;
begin
  foreach fn in array array[
    'admin_internal.publish_domain(text,jsonb,bigint,text)',
    'public.admin_apply_due_publications()',
    'public.admin_discard_workspace_draft(text,bigint)',
    'public.admin_preview_schedule_notices(jsonb,bigint,text)',
    'public.admin_publish_bidflow(jsonb,bigint)',
    'public.admin_publish_controls(text,jsonb,bigint)',
    'public.admin_publish_schedule_with_notice(jsonb,bigint,uuid)',
    'public.admin_save_student_note(text,text,bigint)',
    'public.admin_save_workspace_draft(text,jsonb,jsonb,bigint,bigint)',
    'public.admin_schedule_domain(text,jsonb,bigint,timestamptz,boolean,uuid)',
    'public.save_bidflow_backup(text,text,bigint,jsonb)'
  ]::regprocedure[] loop
    def := pg_get_functiondef(fn);
    -- The scheduled publisher reads the code instead of raising it. Keep real
    -- database serialization failures (40001) going to review as well.
    if def like '%sqlstate in (''PT409'',''40001'')%' then continue; end if;
    def := replace(def, 'sqlstate=''40001''', 'sqlstate in (''PT409'',''~40001~'')');
    def := regexp_replace(def, '(errcode\s*=\s*)''40001''', '\1''PT409''', 'g');
    execute replace(def, '~40001~', '40001');
  end loop;
end $$;
