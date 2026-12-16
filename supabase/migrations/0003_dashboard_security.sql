-- SignalGuard Phase 4: lock down what signed-in users can write directly, and enforce plan limits in the database.
--
-- RLS decides which rows a member can touch. Column grants decide which fields. Billing, secrets, tokens
-- and status-page settings are written only by server code using the service role.

-- ---------------------------------------------------------------------------
-- Plan limits. Must stay in sync with PLAN_LIMITS in packages/core/src/plans.ts.
-- ---------------------------------------------------------------------------
create or replace function public.plan_limit(p_tier text, p_resource text)
returns int
language sql
immutable
as $$
  select case p_resource
    when 'domains' then case p_tier when 'site' then 1 when 'agency' then 10 when 'scale' then 30 else 0 end
    when 'active_journeys' then case p_tier when 'site' then 3 when 'agency' then 30 when 'scale' then 100 else 0 end
    else 0
  end;
$$;

create or replace function public.enforce_domain_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tier text;
  v_count int;
begin
  select plan_tier into v_tier from public.workspaces where id = new.workspace_id for update;
  select count(*) into v_count from public.domains where workspace_id = new.workspace_id and not is_paused_by_plan;
  if v_count >= public.plan_limit(v_tier, 'domains') then
    raise exception 'PLAN_DOMAIN_LIMIT_REACHED' using errcode = 'P0001',
      hint = format('Plan %s allows %s monitored domain(s).', v_tier, public.plan_limit(v_tier, 'domains'));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_domain_limit on public.domains;
create trigger trg_enforce_domain_limit
  before insert on public.domains
  for each row execute function public.enforce_domain_limit();

create or replace function public.enforce_journey_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tier text;
  v_count int;
begin
  if not new.is_active then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.is_active then
    return new;
  end if;
  select plan_tier into v_tier from public.workspaces where id = new.workspace_id for update;
  select count(*) into v_count from public.journeys
    where workspace_id = new.workspace_id and is_active and id <> new.id;
  if v_count >= public.plan_limit(v_tier, 'active_journeys') then
    raise exception 'PLAN_JOURNEY_LIMIT_REACHED' using errcode = 'P0001',
      hint = format('Plan %s allows %s active journey(s).', v_tier, public.plan_limit(v_tier, 'active_journeys'));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_journey_limit on public.journeys;
create trigger trg_enforce_journey_limit
  before insert or update of is_active on public.journeys
  for each row execute function public.enforce_journey_limit();

-- A journey must belong to a domain in the same workspace.
create or replace function public.enforce_journey_domain_workspace()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.domains d where d.id = new.domain_id and d.workspace_id = new.workspace_id) then
    raise exception 'JOURNEY_DOMAIN_MISMATCH' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_journey_domain_workspace on public.journeys;
create trigger trg_enforce_journey_domain_workspace
  before insert or update of domain_id, workspace_id on public.journeys
  for each row execute function public.enforce_journey_domain_workspace();

-- ---------------------------------------------------------------------------
-- Column-level privileges for signed-in users.
-- ---------------------------------------------------------------------------
-- Workspaces: created by the server (service role). Members may edit cosmetic settings only.
revoke insert, update, delete on public.workspaces from anon, authenticated;
grant update (name, digest_timezone, digest_day_hour, brand_logo_url, updated_at) on public.workspaces to authenticated;

-- Domains: add/remove hostnames and set a custom user agent. Tokens, passcodes, status slugs and
-- plan pauses are server-only.
revoke insert, update on public.domains from anon, authenticated;
grant insert (workspace_id, hostname, custom_user_agent) on public.domains to authenticated;
grant update (custom_user_agent) on public.domains to authenticated;

-- Journeys: editable content, but not the scheduler's bookkeeping columns.
revoke insert, update on public.journeys from anon, authenticated;
grant insert (workspace_id, domain_id, name, start_url, proxy_region, steps_json, baseline_assertions, schedule_preset, is_active)
  on public.journeys to authenticated;
grant update (name, start_url, proxy_region, steps_json, baseline_assertions, schedule_preset, is_active, updated_at)
  on public.journeys to authenticated;

-- Incidents: written by the worker pipeline; members may only mute or resolve.
revoke insert, update, delete on public.incidents from anon, authenticated;
grant update (status, muted_until, resolved_at, updated_at) on public.incidents to authenticated;

-- Workspace membership and anonymous tables are server-only.
revoke insert, update, delete on public.workspace_members from anon, authenticated;
revoke all on public.paddle_events_processed from anon, authenticated;
revoke all on public.public_rate_limits from anon, authenticated;
