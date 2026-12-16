-- SignalGuard Release 1.3: permission-based roles with custom roles, private RLS helpers,
-- plan entitlements that resume work after an upgrade, and Supabase security advisor fixes.

-- ---------------------------------------------------------------------------
-- 1. A private schema for the helpers RLS policies call. It isn't exposed through the Data API,
--    so signed-in users can't call these SECURITY DEFINER functions directly.
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- The permission catalog. Keep in sync with PERMISSIONS in packages/core/src/permissions.ts.
create or replace function private.all_permissions()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'domains.manage', 'domains.delete', 'journeys.manage', 'journeys.run', 'incidents.manage',
    'status_pages.manage', 'alerts.manage', 'workspace.manage', 'billing.manage',
    'team.invite', 'team.manage', 'roles.manage'
  ]::text[];
$$;
revoke all on function private.all_permissions() from public;
grant execute on function private.all_permissions() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Roles. Built-in roles have no workspace; custom roles belong to one workspace.
--    The workspace owner holds no role: they always have every permission.
-- ---------------------------------------------------------------------------
create table if not exists public.workspace_roles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  system_key text unique check (system_key in ('admin', 'member', 'viewer')),
  name text not null check (char_length(btrim(name)) between 2 and 40),
  description text not null default '' check (char_length(description) <= 200),
  permissions text[] not null default '{}' check (permissions <@ private.all_permissions()),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workspace_roles_scope_check check ((workspace_id is null) = (system_key is not null))
);

create unique index if not exists workspace_roles_name_per_workspace
  on public.workspace_roles (workspace_id, lower(btrim(name)))
  where workspace_id is not null;
create index if not exists workspace_roles_workspace on public.workspace_roles (workspace_id);

-- Fixed ids so code and data can refer to the built-in roles. Keep in sync with SYSTEM_ROLES in core.
insert into public.workspace_roles (id, system_key, name, description, permissions) values
  ('00000000-0000-4000-8000-00000000a001', 'admin', 'Admin',
   'Everything except billing: domains, journeys, incidents, status pages, settings, alerts, the team and roles.',
   array['domains.manage', 'domains.delete', 'journeys.manage', 'journeys.run', 'incidents.manage',
         'status_pages.manage', 'alerts.manage', 'workspace.manage', 'team.invite', 'team.manage', 'roles.manage']),
  ('00000000-0000-4000-8000-00000000a002', 'member', 'Member',
   'Adds domains, builds and runs journeys, handles incidents and publishes status pages.',
   array['domains.manage', 'journeys.manage', 'journeys.run', 'incidents.manage', 'status_pages.manage']),
  ('00000000-0000-4000-8000-00000000a003', 'viewer', 'Viewer',
   'Read-only: sees domains, runs, incidents and reports, and gets alerts.',
   '{}'::text[])
on conflict (id) do update
  set name = excluded.name, description = excluded.description, permissions = excluded.permissions, updated_at = now();

alter table public.workspace_roles enable row level security;
revoke all on public.workspace_roles from anon, authenticated;
grant select on public.workspace_roles to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Members and invites point at a role. role stays 'owner' for the owner and 'member' for
--    everyone else; role_id says what a non-owner may do.
-- ---------------------------------------------------------------------------
alter table public.workspace_members
  add column if not exists role_id uuid references public.workspace_roles(id);
alter table public.workspace_members drop constraint if exists workspace_members_role_check;
update public.workspace_members
  set role_id = case role when 'admin' then '00000000-0000-4000-8000-00000000a001'::uuid
                          else '00000000-0000-4000-8000-00000000a002'::uuid end
  where role <> 'owner' and role_id is null;
update public.workspace_members set role = 'member' where role = 'admin';
update public.workspace_members set role_id = null where role = 'owner';
alter table public.workspace_members
  add constraint workspace_members_role_check check (role in ('owner', 'member'));
alter table public.workspace_members drop constraint if exists workspace_members_role_id_check;
alter table public.workspace_members
  add constraint workspace_members_role_id_check check ((role = 'owner') = (role_id is null));
create index if not exists idx_members_role on public.workspace_members (role_id);

alter table public.workspace_invites
  add column if not exists role_id uuid references public.workspace_roles(id) on delete cascade;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'workspace_invites' and column_name = 'role') then
    execute $q$
      update public.workspace_invites
        set role_id = case role when 'admin' then '00000000-0000-4000-8000-00000000a001'::uuid
                                else '00000000-0000-4000-8000-00000000a002'::uuid end
        where role_id is null
    $q$;
    alter table public.workspace_invites drop column role;
  end if;
end $$;
alter table public.workspace_invites alter column role_id set not null;
create index if not exists idx_invites_role on public.workspace_invites (role_id);

-- ---------------------------------------------------------------------------
-- 4. RLS helpers.
-- ---------------------------------------------------------------------------
create or replace function private.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.has_permission(p_workspace_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    left join public.workspace_roles r on r.id = m.role_id
    where m.workspace_id = p_workspace_id
      and m.user_id = (select auth.uid())
      and (m.role = 'owner' or p_permission = any (r.permissions))
  );
$$;

revoke all on function private.is_workspace_member(uuid) from public;
revoke all on function private.has_permission(uuid, text) from public;
grant execute on function private.is_workspace_member(uuid) to authenticated, service_role;
grant execute on function private.has_permission(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Policies, re-created on the private helpers and scoped to signed-in users.
--    Writes that need finer rules than a row can express (settings, secrets, billing, the team
--    and roles) go through server code with the service role after a permission check.
-- ---------------------------------------------------------------------------
drop policy if exists "ws_member_select" on public.workspaces;
drop policy if exists "ws_admin_update" on public.workspaces;
drop policy if exists "ws_owner_update" on public.workspaces;
drop policy if exists "ws_member_insert" on public.workspaces;
create policy "ws_member_select" on public.workspaces
  for select to authenticated using (private.is_workspace_member(id));
revoke insert, update, delete on public.workspaces from anon, authenticated;

drop policy if exists "members_select" on public.workspace_members;
create policy "members_select" on public.workspace_members
  for select to authenticated using (private.is_workspace_member(workspace_id));

drop policy if exists "roles_select" on public.workspace_roles;
create policy "roles_select" on public.workspace_roles
  for select to authenticated using (workspace_id is null or private.is_workspace_member(workspace_id));

drop policy if exists "domains_member_select" on public.domains;
drop policy if exists "domains_member_insert" on public.domains;
drop policy if exists "domains_member_update" on public.domains;
drop policy if exists "domains_admin_delete" on public.domains;
drop policy if exists "domains_tenant_all" on public.domains;
drop policy if exists "domains_select" on public.domains;
drop policy if exists "domains_insert" on public.domains;
drop policy if exists "domains_update" on public.domains;
drop policy if exists "domains_delete" on public.domains;
create policy "domains_select" on public.domains
  for select to authenticated using (private.is_workspace_member(workspace_id));
create policy "domains_insert" on public.domains
  for insert to authenticated with check (private.has_permission(workspace_id, 'domains.manage'));
create policy "domains_update" on public.domains
  for update to authenticated
  using (private.has_permission(workspace_id, 'domains.manage'))
  with check (private.has_permission(workspace_id, 'domains.manage'));
create policy "domains_delete" on public.domains
  for delete to authenticated using (private.has_permission(workspace_id, 'domains.delete'));

drop policy if exists "journeys_tenant_all" on public.journeys;
drop policy if exists "journeys_select" on public.journeys;
drop policy if exists "journeys_insert" on public.journeys;
drop policy if exists "journeys_update" on public.journeys;
drop policy if exists "journeys_delete" on public.journeys;
create policy "journeys_select" on public.journeys
  for select to authenticated using (private.is_workspace_member(workspace_id));
create policy "journeys_insert" on public.journeys
  for insert to authenticated with check (private.has_permission(workspace_id, 'journeys.manage'));
create policy "journeys_update" on public.journeys
  for update to authenticated
  using (private.has_permission(workspace_id, 'journeys.manage'))
  with check (private.has_permission(workspace_id, 'journeys.manage'));
create policy "journeys_delete" on public.journeys
  for delete to authenticated using (private.has_permission(workspace_id, 'journeys.manage'));

drop policy if exists "incidents_tenant_all" on public.incidents;
drop policy if exists "incidents_select" on public.incidents;
drop policy if exists "incidents_update" on public.incidents;
create policy "incidents_select" on public.incidents
  for select to authenticated using (private.is_workspace_member(workspace_id));
create policy "incidents_update" on public.incidents
  for update to authenticated
  using (private.has_permission(workspace_id, 'incidents.manage'))
  with check (private.has_permission(workspace_id, 'incidents.manage'));

drop policy if exists "runs_tenant_select" on public.audit_runs;
drop policy if exists "runs_select" on public.audit_runs;
create policy "runs_select" on public.audit_runs
  for select to authenticated using (workspace_id is not null and private.is_workspace_member(workspace_id));
revoke insert, update, delete on public.audit_runs from anon, authenticated;

-- Server-only tables: RLS on with an explicit deny for the API roles. The service role bypasses RLS.
drop policy if exists "invites_server_only" on public.workspace_invites;
create policy "invites_server_only" on public.workspace_invites
  for all to anon, authenticated using (false) with check (false);

alter table public.public_rate_limits enable row level security;
drop policy if exists "rate_limits_server_only" on public.public_rate_limits;
create policy "rate_limits_server_only" on public.public_rate_limits
  for all to anon, authenticated using (false) with check (false);

alter table public.paddle_events_processed enable row level security;
drop policy if exists "paddle_events_server_only" on public.paddle_events_processed;
create policy "paddle_events_server_only" on public.paddle_events_processed
  for all to anon, authenticated using (false) with check (false);

-- TRUNCATE skips RLS; the API never needs it.
revoke truncate on all tables in schema public from anon, authenticated;

-- The old helpers lived in the exposed public schema. No policy uses them any more.
drop function if exists public.workspace_role(uuid);
drop function if exists public.is_workspace_member(uuid);

-- ---------------------------------------------------------------------------
-- 6. Team listing for server code, with each member's role id.
-- ---------------------------------------------------------------------------
drop function if exists public.get_workspace_members(uuid);
create function public.get_workspace_members(p_workspace_id uuid)
returns table (user_id uuid, email text, role text, role_id uuid, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, u.email::text, m.role, m.role_id, m.created_at
  from public.workspace_members m
  join auth.users u on u.id = m.user_id
  where m.workspace_id = p_workspace_id
  order by (m.role = 'owner') desc, m.created_at;
$$;
revoke all on function public.get_workspace_members(uuid) from public, anon, authenticated;
grant execute on function public.get_workspace_members(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Plan entitlements. A downgrade pauses what the plan no longer covers and remembers it;
--    an upgrade resumes it, oldest first, up to the new limits. Nothing is ever deleted.
-- ---------------------------------------------------------------------------
alter table public.journeys add column if not exists paused_by_plan boolean not null default false;
alter table public.domains add column if not exists status_paused_by_plan boolean not null default false;
grant update (paused_by_plan) on public.journeys to authenticated;

-- Journeys switched off on plan-paused domains before this release were paused by the plan.
update public.journeys j
  set paused_by_plan = true
  from public.domains d
  where j.domain_id = d.id and d.is_paused_by_plan and not j.is_active and not j.paused_by_plan;

create or replace function public.apply_plan_entitlements(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tier text;
  v_domain_limit int;
  v_journey_limit int;
  v_status_pages boolean;
  v_domains_paused int := 0;
  v_domains_resumed int := 0;
  v_journeys_paused int := 0;
  v_journeys_resumed int := 0;
  v_pages_off int := 0;
  v_pages_on int := 0;
  v_room int;
  v_n int;
begin
  select plan_tier into v_tier from public.workspaces where id = p_workspace_id for update;
  if not found then
    return null;
  end if;
  v_domain_limit := public.plan_limit(v_tier, 'domains');
  v_journey_limit := public.plan_limit(v_tier, 'active_journeys');
  v_status_pages := v_tier in ('agency', 'scale');

  -- Domains: the oldest stay monitored up to the limit, the rest pause.
  with ranked as (
    select d.id, row_number() over (order by d.created_at, d.id) > v_domain_limit as over_limit
    from public.domains d
    where d.workspace_id = p_workspace_id
  ), changed as (
    update public.domains d
      set is_paused_by_plan = r.over_limit
      from ranked r
      where d.id = r.id and d.is_paused_by_plan is distinct from r.over_limit
      returning r.over_limit
  )
  select count(*) filter (where over_limit), count(*) filter (where not over_limit)
    into v_domains_paused, v_domains_resumed
    from changed;

  -- Journeys on paused domains stop.
  update public.journeys j
    set is_active = false, paused_by_plan = true, updated_at = now()
    from public.domains d
    where j.domain_id = d.id and d.workspace_id = p_workspace_id and d.is_paused_by_plan and j.is_active;
  get diagnostics v_n = row_count;
  v_journeys_paused := v_n;

  -- Over the active-journey limit: the oldest keep running.
  with ranked as (
    select j.id, row_number() over (order by j.created_at, j.id) as rn
    from public.journeys j
    where j.workspace_id = p_workspace_id and j.is_active
  )
  update public.journeys j
    set is_active = false, paused_by_plan = true, updated_at = now()
    from ranked r
    where j.id = r.id and r.rn > v_journey_limit;
  get diagnostics v_n = row_count;
  v_journeys_paused := v_journeys_paused + v_n;

  -- Resume journeys the plan paused, oldest first, while there's room.
  select greatest(v_journey_limit - count(*), 0) into v_room
    from public.journeys j
    where j.workspace_id = p_workspace_id and j.is_active;
  with candidates as (
    select j.id, row_number() over (order by j.created_at, j.id) as rn
    from public.journeys j
    join public.domains d on d.id = j.domain_id
    where j.workspace_id = p_workspace_id and not j.is_active and j.paused_by_plan and not d.is_paused_by_plan
  )
  update public.journeys j
    set is_active = true, paused_by_plan = false, updated_at = now()
    from candidates c
    where j.id = c.id and c.rn <= v_room;
  get diagnostics v_journeys_resumed = row_count;

  -- Client status pages are on Agency and Scale.
  if v_status_pages then
    update public.domains
      set public_status_enabled = true, status_paused_by_plan = false
      where workspace_id = p_workspace_id and status_paused_by_plan and public_status_slug is not null;
    get diagnostics v_pages_on = row_count;
  else
    update public.domains
      set public_status_enabled = false, status_paused_by_plan = true
      where workspace_id = p_workspace_id and public_status_enabled;
    get diagnostics v_pages_off = row_count;
  end if;

  return jsonb_build_object(
    'tier', v_tier,
    'domains_paused', v_domains_paused, 'domains_resumed', v_domains_resumed,
    'journeys_paused', v_journeys_paused, 'journeys_resumed', v_journeys_resumed,
    'status_pages_off', v_pages_off, 'status_pages_on', v_pages_on
  );
end;
$$;
revoke all on function public.apply_plan_entitlements(uuid) from public, anon, authenticated;
grant execute on function public.apply_plan_entitlements(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 8. pg_net belongs in the extensions schema, not public (Supabase advisor 0014).
--    Its functions stay in the net schema, so the cron caller is unaffected.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
             where e.extname = 'pg_net' and n.nspname = 'public') then
    drop extension pg_net;
    create extension pg_net with schema extensions;
  end if;
end $$;
