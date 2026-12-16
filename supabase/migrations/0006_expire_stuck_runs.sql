-- Runs that never reached a browser (dead-lettered job, browser quota exhausted for hours) would
-- otherwise show "Waiting for a browser" forever. After 3 hours they are closed as errors, and a
-- confirmation re-run that never ran settles its first run, so pages and digests stay truthful.
create or replace function public.expire_stuck_runs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with stuck as (
    update public.audit_runs
       set status = 'error',
           consent_results = coalesce(consent_results, '{}'::jsonb)
             || jsonb_build_object('console_errors', jsonb_build_array('RUN_EXPIRED: no browser picked this run up within 3 hours'))
     where status in ('queued', 'running')
       and created_at < now() - interval '3 hours'
    returning id, parent_run_id
  ), parents as (
    update public.audit_runs p
       set awaiting_confirmation = false
      from stuck
     where p.id = stuck.parent_run_id
    returning p.id
  )
  select count(*) into v_count from stuck;
  return v_count;
end;
$$;
revoke all on function public.expire_stuck_runs() from public, anon, authenticated;

select cron.schedule('sg-expire-stuck-runs', '20 * * * *', $$select public.expire_stuck_runs()$$);
