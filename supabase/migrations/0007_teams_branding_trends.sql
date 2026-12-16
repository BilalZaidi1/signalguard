-- SignalGuard Release 1.2: team roles and invites, agency logos, the 30-day health trend and annual billing.

-- ---------------------------------------------------------------------------
-- 1. Roles. owner: everything, including billing. admin: settings, alerts, logo and team, but not billing.
--    member: domains, journeys, incidents and status pages (FSD ACT-03).
-- ---------------------------------------------------------------------------
alter table public.workspace_members drop constraint if exists workspace_members_role_check;
alter table public.workspace_members
  add constraint workspace_members_role_check check (role in ('owner', 'admin', 'member'));

create or replace function public.workspace_role(ws_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.workspace_members where workspace_id = ws_id and user_id = auth.uid();
$$;

revoke execute on function public.workspace_role(uuid) from public, anon;
grant execute on function public.workspace_role(uuid) to authenticated, service_role;

-- Owners and admins may edit workspace settings. Billing, secrets and the logo stay server-only.
drop policy if exists "ws_owner_update" on public.workspaces;
drop policy if exists "ws_admin_update" on public.workspaces;
create policy "ws_admin_update" on public.workspaces
  for update
  using (public.workspace_role(id) in ('owner', 'admin'))
  with check (public.workspace_role(id) in ('owner', 'admin'));
revoke update (brand_logo_url) on public.workspaces from authenticated;

-- Members add and edit domains; deleting one (and its history) is for owners and admins.
drop policy if exists "domains_tenant_all" on public.domains;
drop policy if exists "domains_member_select" on public.domains;
drop policy if exists "domains_member_insert" on public.domains;
drop policy if exists "domains_member_update" on public.domains;
drop policy if exists "domains_admin_delete" on public.domains;
create policy "domains_member_select" on public.domains
  for select using (public.is_workspace_member(workspace_id));
create policy "domains_member_insert" on public.domains
  for insert with check (public.is_workspace_member(workspace_id));
create policy "domains_member_update" on public.domains
  for update using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "domains_admin_delete" on public.domains
  for delete using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- ---------------------------------------------------------------------------
-- 2. Seats. Must stay in sync with PLAN_LIMITS in packages/core/src/plans.ts.
-- ---------------------------------------------------------------------------
create or replace function public.plan_limit(p_tier text, p_resource text)
returns int
language sql
immutable
set search_path = public
as $$
  select case p_resource
    when 'domains' then case p_tier when 'site' then 1 when 'agency' then 10 when 'scale' then 30 else 0 end
    when 'active_journeys' then case p_tier when 'site' then 3 when 'agency' then 30 when 'scale' then 100 else 0 end
    when 'seats' then case p_tier when 'agency' then 5 when 'scale' then 15 else 1 end
    else 0
  end;
$$;

create or replace function public.enforce_seat_limit()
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
  select count(*) into v_count from public.workspace_members where workspace_id = new.workspace_id;
  if v_count >= public.plan_limit(v_tier, 'seats') then
    raise exception 'PLAN_SEAT_LIMIT_REACHED' using errcode = 'P0001',
      hint = format('Plan %s allows %s seat(s).', v_tier, public.plan_limit(v_tier, 'seats'));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_seat_limit on public.workspace_members;
create trigger trg_enforce_seat_limit
  before insert on public.workspace_members
  for each row execute function public.enforce_seat_limit();

revoke execute on function public.enforce_seat_limit() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Invites. Only server code reads or writes them; the raw token exists only in the invite link.
-- ---------------------------------------------------------------------------
create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (char_length(email) between 3 and 254),
  role text not null default 'member' check (role in ('admin', 'member')),
  token_hash text not null unique,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz
);

create index if not exists idx_invites_pending_email
  on public.workspace_invites (lower(email))
  where accepted_at is null and revoked_at is null;
create index if not exists idx_invites_workspace on public.workspace_invites (workspace_id, created_at desc);

alter table public.workspace_invites enable row level security;
revoke all on public.workspace_invites from anon, authenticated;

create or replace function public.get_workspace_members(p_workspace_id uuid)
returns table (user_id uuid, email text, role text, joined_at timestamptz)
language sql
stable
security definer
set search_path = public, auth
as $$
  select m.user_id, u.email::text, m.role, m.created_at
  from public.workspace_members m
  join auth.users u on u.id = m.user_id
  where m.workspace_id = p_workspace_id
  order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, m.created_at;
$$;

revoke all on function public.get_workspace_members(uuid) from public, anon, authenticated;
grant execute on function public.get_workspace_members(uuid) to service_role;

-- Accepted, revoked and expired invites are kept 30 days for reference, then deleted.
create or replace function public.purge_stale_invites()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  delete from public.workspace_invites
  where coalesce(accepted_at, revoked_at, expires_at) < now() - interval '30 days';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.purge_stale_invites() from public, anon, authenticated;
grant execute on function public.purge_stale_invites() to service_role;

select cron.schedule('sg-purge-stale-invites', '40 3 * * *', $$select public.purge_stale_invites()$$);

-- ---------------------------------------------------------------------------
-- 4. Agency logos: a public bucket written only by server code (service role) after validation.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('brand-logos', 'brand-logos', true, 524288, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do update
      set public = true,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 5. 30-day health trend: run outcomes per UTC day and journey. Confirmation retries are left out
--    because their result is already folded into the run they re-check; unconfirmed failures are
--    left out until the retry settles them. SECURITY INVOKER, so members only see their own runs.
-- ---------------------------------------------------------------------------
create or replace function public.domain_daily_health(p_domain_id uuid, p_days int default 30)
returns table (day date, journey_id uuid, passed int, warning int, failed int, errors int)
language sql
stable
security invoker
set search_path = public
as $$
  select
    (r.created_at at time zone 'UTC')::date as day,
    r.journey_id,
    (count(*) filter (where r.status = 'passed'))::int as passed,
    (count(*) filter (where r.status in ('warning', 'waf_blocked', 'blocked_oos', 'transient_recovered')))::int as warning,
    (count(*) filter (where r.status = 'failed' and not r.awaiting_confirmation))::int as failed,
    (count(*) filter (where r.status = 'error'))::int as errors
  from public.audit_runs r
  where r.domain_id = p_domain_id
    and r.journey_id is not null
    and r.run_type in ('scheduled_journey', 'manual', 'webhook_deploy')
    and r.created_at >= (
      ((now() at time zone 'UTC')::date - (greatest(1, least(coalesce(p_days, 30), 90)) - 1))::timestamp
      at time zone 'UTC'
    )
  group by 1, 2
  order by 1;
$$;

revoke all on function public.domain_daily_health(uuid, int) from public, anon;
grant execute on function public.domain_daily_health(uuid, int) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Annual billing: the Paddle webhook records whether the subscription renews monthly or yearly.
-- ---------------------------------------------------------------------------
alter table public.workspaces add column if not exists billing_interval text;
alter table public.workspaces drop constraint if exists workspaces_billing_interval_check;
alter table public.workspaces
  add constraint workspaces_billing_interval_check check (billing_interval is null or billing_interval in ('month', 'year'));
