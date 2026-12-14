create extension if not exists "pgcrypto";
create extension if not exists "pg_cron";

-- 1. Workspaces
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  owner_user_id uuid not null references auth.users(id),
  plan_tier text not null default 'free' check (plan_tier in ('free', 'site', 'agency', 'scale')),
  billing_status text not null default 'active' check (billing_status in ('active', 'past_due', 'canceled', 'paused')),
  past_due_since timestamptz,
  billing_updated_at timestamptz not null default now(),
  paddle_customer_id text unique,
  paddle_subscription_id text unique,
  slack_webhook_url_enc text,
  digest_timezone text not null default 'UTC',
  digest_day_hour text not null default 'MON_08',
  brand_logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Workspace Members
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- Auto-insert workspace owner into workspace_members
create or replace function public.handle_new_workspace_owner()
returns trigger language plpgsql security definer as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  values (new.id, new.owner_user_id, 'owner')
  on conflict do nothing;
  return new;
end;
$$;

create trigger on_workspace_created
  after insert on public.workspaces
  for each row execute function public.handle_new_workspace_owner();

-- 3. Domains
create table public.domains (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  hostname text not null,
  is_paused_by_plan boolean not null default false,
  custom_user_agent text,
  custom_header_key text,
  custom_header_val_enc text,
  webhook_token_hash text,
  last_webhook_triggered_at timestamptz,
  public_status_enabled boolean not null default false,
  public_status_slug text,
  status_passcode_hash text,
  last_health_score smallint check (last_health_score between 0 and 100),
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, hostname),
  unique (workspace_id, public_status_slug)
);

-- 4. Journeys
create table public.journeys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  domain_id uuid not null references public.domains(id) on delete cascade,
  name text not null,
  start_url text not null,
  proxy_region text not null default 'eu' check (proxy_region in ('eu', 'us', 'uk')),
  steps_json jsonb not null,
  baseline_assertions jsonb not null,
  schedule_preset text not null default 'daily_06' check (schedule_preset in ('daily_06', 'every_12h', 'every_6h')),
  schedule_slot_minute smallint not null default floor(random() * 60),
  next_run_at timestamptz not null default now(),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Audit Runs
create table public.audit_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  domain_id uuid references public.domains(id) on delete cascade,
  journey_id uuid references public.journeys(id) on delete set null,
  public_slug text unique,
  target_url text not null,
  proxy_region text not null default 'eu',
  run_type text not null check (run_type in ('free_audit', 'scheduled_journey', 'confirmation_retry', 'webhook_deploy', 'manual', 'calibration')),
  status text not null default 'queued' check (status in ('queued', 'running', 'passed', 'warning', 'failed', 'waf_blocked', 'blocked_oos', 'transient_recovered', 'error')),
  awaiting_confirmation boolean not null default false,
  parent_run_id uuid references public.audit_runs(id),
  health_score smallint check (health_score between 0 and 100),
  cmp_detected text,
  consent_results jsonb not null default '{}'::jsonb,
  findings_json jsonb not null default '[]'::jsonb,
  selector_heal_log jsonb not null default '[]'::jsonb,
  r2_artifact_key text,
  duration_ms integer,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- 6. Incidents
create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  domain_id uuid not null references public.domains(id) on delete cascade,
  journey_id uuid not null references public.journeys(id) on delete cascade,
  first_run_id uuid not null references public.audit_runs(id),
  latest_run_id uuid not null references public.audit_runs(id),
  last_good_run_id uuid references public.audit_runs(id),
  severity text not null check (severity in ('critical', 'warning')),
  category text not null check (category in ('pre_consent_leak', 'reject_leak', 'missing_event', 'param_drop', 'duplicate_fire', 'consent_mode_error')),
  status text not null default 'open' check (status in ('open', 'muted', 'resolved')),
  muted_until timestamptz,
  ai_summary text not null,
  ai_root_cause text not null,
  ai_remediation_steps jsonb not null default '[]'::jsonb,
  ai_code_snippet text,
  ai_fix_markdown text not null,
  ai_fallback_used boolean not null default false,
  last_notified_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Paddle Idempotency & Anonymous IP Rate Limits
create table public.paddle_events_processed (
  event_id text primary key,
  event_type text not null,
  occurred_at timestamptz not null,
  processed_at timestamptz not null default now()
);

create table public.public_rate_limits (
  ip_hash text not null,
  window_bucket timestamptz not null,
  request_count integer not null default 1,
  primary key (ip_hash, window_bucket)
);

-- Indexes
create index idx_journeys_scheduler on public.journeys (next_run_at) where is_active = true;
create index idx_runs_domain_created on public.audit_runs (domain_id, created_at desc);
create index idx_runs_expires on public.audit_runs (expires_at) where expires_at is not null;
create index idx_incidents_open_dedupe on public.incidents (journey_id, category) where status in ('open', 'muted');
create index idx_incidents_ws_status on public.incidents (workspace_id, status, created_at desc);

-- Row-Level Security
create or replace function public.is_workspace_member(ws_id uuid)
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = ws_id and user_id = auth.uid()
  );
$$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.domains enable row level security;
alter table public.journeys enable row level security;
alter table public.audit_runs enable row level security;
alter table public.incidents enable row level security;

create policy "ws_member_select" on public.workspaces for select using (public.is_workspace_member(id));
create policy "ws_owner_update" on public.workspaces for update using (owner_user_id = auth.uid());
create policy "ws_member_insert" on public.workspaces for insert with check (owner_user_id = auth.uid());

create policy "members_select" on public.workspace_members for select using (public.is_workspace_member(workspace_id));

create policy "domains_tenant_all" on public.domains
  for all using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy "journeys_tenant_all" on public.journeys
  for all using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy "runs_tenant_select" on public.audit_runs
  for select using (workspace_id is not null and public.is_workspace_member(workspace_id));

create policy "incidents_tenant_all" on public.incidents
  for all using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
