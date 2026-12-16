-- Release 1.1: alert preferences and faster journey/run lookups.

-- Workspace owners can turn email alerts off (Slack-only teams). Digest emails are separate.
alter table public.workspaces
  add column if not exists email_alerts_enabled boolean not null default true;

grant update (email_alerts_enabled) on public.workspaces to authenticated;

-- Journey page: latest runs of one journey.
create index if not exists idx_runs_journey_created on public.audit_runs (journey_id, created_at desc)
  where journey_id is not null;

-- Confirmation retries are looked up by their parent run.
create index if not exists idx_runs_parent on public.audit_runs (parent_run_id)
  where parent_run_id is not null;
