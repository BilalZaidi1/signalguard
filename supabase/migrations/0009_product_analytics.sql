-- SignalGuard Release 1.3: first-party product analytics.
--
-- A few server-side funnel events (PRD §11), kept in our own database: no cookies, no third
-- parties and no user IDs (an event names its workspace at most). Only server code writes them,
-- and they are read from the SQL editor, never through the Data API:
--
--   select * from private.product_funnel_weekly;

create table if not exists public.product_events (
  id bigint generated always as identity primary key,
  event text not null check (event ~ '^[a-z][a-z0-9_]{2,59}$'),
  workspace_id uuid references public.workspaces(id) on delete set null,
  properties jsonb not null default '{}'::jsonb check (octet_length(properties::text) <= 2048),
  occurred_at timestamptz not null default now()
);
create index if not exists idx_product_events_time on public.product_events (occurred_at desc);
create index if not exists idx_product_events_event_time on public.product_events (event, occurred_at desc);
create index if not exists idx_product_events_workspace on public.product_events (workspace_id);

alter table public.product_events enable row level security;
revoke all on public.product_events from anon, authenticated;
drop policy if exists "product_events_server_only" on public.product_events;
create policy "product_events_server_only" on public.product_events
  for all to anon, authenticated using (false) with check (false);

-- The funnel by week, newest first.
create or replace view private.product_funnel_weekly with (security_invoker = true) as
select
  date_trunc('week', occurred_at)::date as week_starting,
  count(*) filter (where event = 'public_audit_completed') as free_audits,
  count(*) filter (where event = 'report_claimed') as reports_saved,
  count(*) filter (where event = 'workspace_created') as workspaces_created,
  count(*) filter (where event = 'domain_added') as domains_added,
  count(*) filter (where event = 'journey_baseline_locked') as journeys_locked,
  count(*) filter (where event = 'paddle_checkout_completed') as checkouts
from public.product_events
group by 1
order by 1 desc;
revoke all on private.product_funnel_weekly from public, anon, authenticated;

-- Keep about 13 months. Re-running this migration updates the job by name.
select cron.schedule(
  'sg-purge-product-events',
  '45 3 * * 0',
  $$delete from public.product_events where occurred_at < now() - interval '400 days'$$
);
