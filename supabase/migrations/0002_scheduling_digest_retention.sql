-- SignalGuard Phase 3: scheduled journey dispatch, Monday digest, billing pause, data retention.
--
-- Before applying, store two secrets in Supabase Vault (Dashboard → Project Settings → Vault, or SQL):
--   select vault.create_secret('https://signalguard.dev', 'sg_app_url');
--   select vault.create_secret('<same value as CRON_SECRET in Vercel>', 'sg_cron_secret');

create extension if not exists "pg_net";

alter table public.workspaces add column if not exists last_digest_sent_at timestamptz;

-- ---------------------------------------------------------------------------
-- Next run time. Mirrors computeNextRunAt() in packages/core/src/scheduling/schedule.ts.
-- ---------------------------------------------------------------------------
create or replace function public.compute_next_run_at(p_preset text, p_slot_minute smallint, p_from timestamptz)
returns timestamptz
language plpgsql
immutable
as $$
declare
  hours int[];
  h int;
  day_offset int;
  base date := (p_from at time zone 'UTC')::date;
  minute int := least(59, greatest(0, p_slot_minute));
  candidate timestamptz;
begin
  hours := case p_preset
    when 'daily_06' then array[6]
    when 'every_12h' then array[6, 18]
    when 'every_6h' then array[0, 6, 12, 18]
    else array[6]
  end;
  for day_offset in 0..1 loop
    foreach h in array hours loop
      candidate := ((base + day_offset)::timestamp + make_interval(hours => h, mins => minute)) at time zone 'UTC';
      if candidate > p_from then
        return candidate;
      end if;
    end loop;
  end loop;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Claim due journeys: lock, advance next_run_at, open a queued run, return job rows.
-- SKIP LOCKED makes overlapping sweeps safe.
-- ---------------------------------------------------------------------------
create or replace function public.claim_due_journeys(p_limit int default 100)
returns table (
  run_id uuid,
  journey_id uuid,
  domain_id uuid,
  workspace_id uuid,
  start_url text,
  proxy_region text,
  steps_json jsonb,
  baseline_assertions jsonb,
  custom_user_agent text,
  custom_header_key text,
  custom_header_val_enc text
)
language sql
security definer
set search_path = public
as $$
  with due as (
    select j.id
    from public.journeys j
    join public.domains d on d.id = j.domain_id
    join public.workspaces w on w.id = j.workspace_id
    where j.is_active
      and j.next_run_at <= now()
      and not d.is_paused_by_plan
      and w.plan_tier <> 'free'
      and w.billing_status in ('active', 'past_due')
    order by j.next_run_at
    limit greatest(1, least(p_limit, 500))
    for update of j skip locked
  ),
  advanced as (
    update public.journeys j
    set next_run_at = public.compute_next_run_at(j.schedule_preset, j.schedule_slot_minute, now()),
        updated_at = now()
    from due
    where j.id = due.id
    returning j.*
  ),
  runs as (
    insert into public.audit_runs (workspace_id, domain_id, journey_id, target_url, proxy_region, run_type, status)
    select a.workspace_id, a.domain_id, a.id, a.start_url, a.proxy_region, 'scheduled_journey', 'queued'
    from advanced a
    returning id, journey_id
  )
  select r.id, a.id, a.domain_id, a.workspace_id, a.start_url, a.proxy_region, a.steps_json,
         a.baseline_assertions, d.custom_user_agent, d.custom_header_key, d.custom_header_val_enc
  from runs r
  join advanced a on a.id = r.journey_id
  join public.domains d on d.id = a.domain_id;
$$;

-- If enqueueing fails, drop the queued runs and make their journeys due again.
create or replace function public.release_unsent_runs(p_run_ids uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  update public.journeys j
  set next_run_at = now()
  from public.audit_runs r
  where r.id = any(p_run_ids) and r.journey_id = j.id and r.status = 'queued';

  delete from public.audit_runs
  where id = any(p_run_ids) and status = 'queued';
$$;

-- ---------------------------------------------------------------------------
-- Billing: pause workspaces that stay past_due beyond the 72-hour grace period.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_past_due_pause()
returns integer
language sql
security definer
set search_path = public
as $$
  with paused as (
    update public.workspaces
    set billing_status = 'paused', billing_updated_at = now(), updated_at = now()
    where billing_status = 'past_due'
      and past_due_since is not null
      and past_due_since < now() - interval '72 hours'
    returning 1
  )
  select count(*)::int from paused;
$$;

-- ---------------------------------------------------------------------------
-- Retention: free audits 7 days, Site plan 90 days, Agency/Scale 180 days.
-- R2 artifacts expire through a bucket lifecycle rule (see README).
-- ---------------------------------------------------------------------------
create or replace function public.purge_expired_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_incidents int;
  v_runs int;
  v_rate int;
  v_paddle int;
begin
  -- Resolved incidents older than the workspace's retention window.
  delete from public.incidents i
  using public.workspaces w
  where i.workspace_id = w.id
    and i.status = 'resolved'
    and i.resolved_at < now() - case w.plan_tier when 'site' then interval '90 days' else interval '180 days' end;
  get diagnostics v_incidents = row_count;

  drop table if exists expired_runs;
  create temporary table expired_runs on commit drop as
  select r.id
  from public.audit_runs r
  left join public.workspaces w on w.id = r.workspace_id
  where (
      (r.expires_at is not null and r.expires_at < now())
      or (r.run_type = 'free_audit' and r.created_at < now() - interval '7 days')
      or (r.run_type <> 'free_audit' and r.created_at < now() - case coalesce(w.plan_tier, 'free')
            when 'free' then interval '7 days'
            when 'site' then interval '90 days'
            else interval '180 days' end)
    )
    and not exists (
      select 1 from public.incidents i
      where i.first_run_id = r.id or i.latest_run_id = r.id or i.last_good_run_id = r.id
    );

  update public.audit_runs set parent_run_id = null
  where parent_run_id in (select id from expired_runs);

  delete from public.audit_runs where id in (select id from expired_runs);
  get diagnostics v_runs = row_count;

  delete from public.public_rate_limits where window_bucket < now() - interval '2 days';
  get diagnostics v_rate = row_count;

  delete from public.paddle_events_processed where processed_at < now() - interval '30 days';
  get diagnostics v_paddle = row_count;

  return jsonb_build_object('incidents', v_incidents, 'runs', v_runs, 'rate_limits', v_rate, 'paddle_events', v_paddle);
end;
$$;

-- ---------------------------------------------------------------------------
-- Digest helpers.
-- ---------------------------------------------------------------------------
create or replace function public.get_digest_stats(p_workspace_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'domains_monitored', (select count(*) from public.domains where workspace_id = p_workspace_id and not is_paused_by_plan),
    'domains_healthy', (
      select count(*) from public.domains d
      where d.workspace_id = p_workspace_id and not d.is_paused_by_plan
        and not exists (select 1 from public.incidents i where i.domain_id = d.id and i.status = 'open')
    ),
    'runs_executed', (
      select count(*) from public.audit_runs
      where workspace_id = p_workspace_id and created_at > now() - interval '7 days'
        and run_type in ('scheduled_journey', 'confirmation_retry', 'webhook_deploy', 'manual')
    ),
    'open_incidents', (select count(*) from public.incidents where workspace_id = p_workspace_id and status = 'open'),
    'critical_leaks', (
      select count(*) from public.incidents
      where workspace_id = p_workspace_id and status = 'open' and severity = 'critical'
        and category in ('pre_consent_leak', 'reject_leak')
    ),
    'incidents_resolved', (
      select count(*) from public.incidents
      where workspace_id = p_workspace_id and status = 'resolved' and resolved_at > now() - interval '7 days'
    )
  );
$$;

create or replace function public.get_workspace_member_emails(p_workspace_id uuid)
returns table (email text)
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.email::text
  from public.workspace_members m
  join auth.users u on u.id = m.user_id
  where m.workspace_id = p_workspace_id and u.email is not null;
$$;

-- Only the service role (server-side code and pg_cron) may call these.
revoke all on function public.claim_due_journeys(int) from public, anon, authenticated;
revoke all on function public.release_unsent_runs(uuid[]) from public, anon, authenticated;
revoke all on function public.enforce_past_due_pause() from public, anon, authenticated;
revoke all on function public.purge_expired_data() from public, anon, authenticated;
revoke all on function public.get_digest_stats(uuid) from public, anon, authenticated;
revoke all on function public.get_workspace_member_emails(uuid) from public, anon, authenticated;
grant execute on function public.claim_due_journeys(int) to service_role;
grant execute on function public.release_unsent_runs(uuid[]) to service_role;
grant execute on function public.enforce_past_due_pause() to service_role;
grant execute on function public.purge_expired_data() to service_role;
grant execute on function public.get_digest_stats(uuid) to service_role;
grant execute on function public.get_workspace_member_emails(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- pg_cron schedules (UTC). Re-running this migration updates jobs by name.
-- ---------------------------------------------------------------------------
create or replace function public.sg_call_internal_cron(p_path text)
returns bigint
language sql
security definer
set search_path = public
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sg_app_url') || p_path,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sg_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$;
revoke all on function public.sg_call_internal_cron(text) from public, anon, authenticated;

select cron.schedule('sg-dispatch-journeys', '*/15 * * * *', $$select public.sg_call_internal_cron('/api/v1/internal/cron/dispatch')$$);
select cron.schedule('sg-monday-digest', '2 * * * *', $$select public.sg_call_internal_cron('/api/v1/internal/cron/digest')$$);
select cron.schedule('sg-past-due-pause', '10 * * * *', $$select public.enforce_past_due_pause()$$);
select cron.schedule('sg-retention-purge', '30 3 * * *', $$select public.purge_expired_data()$$);
