# Technical Specification Document (TSD) & API Specification: SignalGuard (v1.0 MVP)


| Document Attribute | Specification |
| --- | --- |
| Document ID | SG-TSD-001 |
| Version | 1.0 (Production Architecture & OpenAPI 3.1 Contract) |
| Parent Documents | SignalGuard PRD v1.0, FSD SG-FSD-001, Design Doc SG-DES-001 |
| Author | Chief Technology Officer |
| Architecture Pattern | Multi-Plane Serverless Control Plane + Edge Synthetic Execution Plane |
| Runtime & Stack | TypeScript 5.x, Next.js 15+ (App Router on Vercel), Supabase (PostgreSQL 16 + Auth + RLS + pg_cron), Cloudflare Workers + Browser Run + Queues + R2, GPT-6.1 Terra, Paddle Billing, Resend, PostHog |


# Part I: Technical Specification Document (TSD)


## 1. System Architecture & Execution Planes

SignalGuard separates low-latency web serving from compute-heavy browser orchestration into four strictly decoupled planes. This prevents slow headless browser sessions from exhausting Next.js serverless pools, keeps unit economics pinned near 89% gross margin, and eliminates Docker/Kubernetes operational overhead during the 4-week MVP build.


| Architectural Plane | Hosting / Technology | Core Responsibilities | Scaling & Failure Isolation |
| --- | --- | --- | --- |
| 1. Control & Web Plane | Vercel (Next.js App Router, Edge Middleware, ISR) | Authenticated dashboard, SSR/ISR public audit & agency status pages, REST API gateway, Paddle & CI/CD webhooks, Turnstile verification, entitlement checks. | Horizontally auto-scaled; zero Chromium binaries; public /audit/{slug} and /status/{ws}/{client} cached at CDN edge (TTFB under 500ms). |
| 2. Synthetic Execution Plane | Cloudflare Workers (Paid) + Browser Run + Cloudflare Queues | Headless Chromium execution (3-state audits & multi-step journeys), live SSE streaming for public audits, 60-second delayed confirmation retries, staggered scheduled sweeps, dead-letter queue (DLQ) recovery. | Up to 200 concurrent browser sessions ($0.09/browser-hr); direct Worker-hosted SSE avoids Vercel serverless execution timeouts. |
| 3. Data, State & Artifact Plane | Supabase PostgreSQL 16 (Supavisor Pooler) + Cloudflare R2 | Multi-tenant relational data with strict Row-Level Security (RLS), pg_cron dispatch triggers, encrypted customer secrets, zero-egress R2 storage for WebP screenshots and full sanitized HAR/JSON network traces. | Transaction-mode connection pooling (port 6543) for serverless callers; R2 absorbs viral audit traffic spikes at $0 egress. |
| 4. Intelligence & Notification Plane | OpenAI API (GPT-6.1 Terra) + Resend + Slack Webhooks + PostHog | Selective LLM calls (Calibration, Single-Pass Self-Heal, Confirmed Incident Triage), Block Kit Slack alerts, Monday 08:00 digests, product analytics. | Strict 8,000ms LLM timeouts with deterministic rule-based fallback templates; $0.00 LLM spend on healthy scheduled runs. |


### 1.1 End-to-End Execution Flows

- Public 20-Second Audit Flow (Zero-Timeout SSE Pattern):  Browser submits POST /api/v1/audits/public (Next.js) with target_url and Cloudflare Turnstile token.  Next.js validates syntax, performs initial DNS SSRF check, enforces 5/hr/IP rate limit, inserts a queued row in audit_runs, signs a 120-second single-use HMAC stream token, and returns 202 Accepted with stream_url pointing directly to the Cloudflare Worker ([https://stream.signalguard.dev/v1/audits/](https://stream.signalguard.dev/v1/audits/){audit_id}/stream?token=...).  Browser opens EventSource(stream_url) against the Cloudflare Worker. The Worker acquires a Cloudflare Browser Run session, streams live SSE phase events (PRE_CONSENT, REJECT_ALL, ACCEPT_ALL), scrubs PII, uploads the WebP screenshot and full sanitized JSON trace to R2, posts the final signed result back to Next.js (POST /api/v1/internal/worker/callback), emits the final result SSE frame, and closes the stream.
Public 20-Second Audit Flow (Zero-Timeout SSE Pattern):

- Browser submits POST /api/v1/audits/public (Next.js) with target_url and Cloudflare Turnstile token.
- Next.js validates syntax, performs initial DNS SSRF check, enforces 5/hr/IP rate limit, inserts a queued row in audit_runs, signs a 120-second single-use HMAC stream token, and returns 202 Accepted with stream_url pointing directly to the Cloudflare Worker ([https://stream.signalguard.dev/v1/audits/](https://stream.signalguard.dev/v1/audits/){audit_id}/stream?token=...).
- Browser opens EventSource(stream_url) against the Cloudflare Worker. The Worker acquires a Cloudflare Browser Run session, streams live SSE phase events (PRE_CONSENT, REJECT_ALL, ACCEPT_ALL), scrubs PII, uploads the WebP screenshot and full sanitized JSON trace to R2, posts the final signed result back to Next.js (POST /api/v1/internal/worker/callback), emits the final result SSE frame, and closes the stream.
- Scheduled Journey & 60-Second Confirmation Retry Flow:  Supabase pg_cron runs every 15 minutes, selecting active paid journeys due for execution in staggered batches (preventing thundering-herd spikes against the 200-browser concurrency cap) and pushes job envelopes to Cloudflare Queue (sg-journey-runs).  Worker consumes the batch, executes deterministic stored Playwright selectors (auto-healing once via GPT-6.1 Terra if a selector breaks), classifies WAF/OOS states, and evaluates baseline_assertions.  If assertions fail on Run #1, the Worker writes awaiting_confirmation = true and enqueues a confirmation message onto Cloudflare Queue (sg-retry-confirm) with native delaySeconds: 60.  Run #2 executes 60 seconds later in a fresh browser session. Only if Run #2 also fails does the callback open/update an incidents row, invoke GPT-6.1 Terra once for the fix ticket, and dispatch Slack + Resend alerts.
Scheduled Journey & 60-Second Confirmation Retry Flow:

- Supabase pg_cron runs every 15 minutes, selecting active paid journeys due for execution in staggered batches (preventing thundering-herd spikes against the 200-browser concurrency cap) and pushes job envelopes to Cloudflare Queue (sg-journey-runs).
- Worker consumes the batch, executes deterministic stored Playwright selectors (auto-healing once via GPT-6.1 Terra if a selector breaks), classifies WAF/OOS states, and evaluates baseline_assertions.
- If assertions fail on Run #1, the Worker writes awaiting_confirmation = true and enqueues a confirmation message onto Cloudflare Queue (sg-retry-confirm) with native delaySeconds: 60.
- Run #2 executes 60 seconds later in a fresh browser session. Only if Run #2 also fails does the callback open/update an incidents row, invoke GPT-6.1 Terra once for the fix ticket, and dispatch Slack + Resend alerts.

## 2. Monorepo & Package Architecture

Use a lean pnpm + Turborepo monorepo so parsing logic, Consent Mode v2 decoders, PII redaction, and Zod schemas remain a single source of truth across Next.js and Cloudflare Workers.

```
signalguard/
├── apps/
│   └── web/                      # Next.js App Router (Vercel)
│       ├── app/
│       │   ├── (public)/         # /, /audit/[slug], /status/[ws]/[client], /tools/[tool]
│       │   ├── (dashboard)/      # /dashboard, /incidents, /journeys, /alerts, /billing
│       │   └── api/v1/           # REST Route Handlers & Webhooks
│       └── lib/                  # Supabase clients, crypto vault, Paddle SDK, PostHog
├── workers/
│   └── auditor/                  # Cloudflare Worker (Wrangler + @cloudflare/playwright)
│       ├── src/
│       │   ├── index.ts          # Fetch (SSE stream) + Queue consumers (runs, retries, DLQ)
│       │   ├── engine/           # 3-state runner, journey executor, WAF/OOS detector
│       │   ├── cmp/              # cmp-registry.v1.json + iframe/shadow/heuristic clicker
│       │   └── security/         # Runtime SSRF route guard & hard abort controller
└── packages/
    └── core/                     # Zero-dependency TypeScript shared library
        ├── parsers/              # GA4 (batched POST), Google Ads, Meta, TikTok, gcs/gcd
        ├── scoring/              # Deterministic 0-100 health score & assertion diff engine
        ├── redaction/            # Recursive zero-PII scrubber
        ├── schemas/              # Shared Zod contracts (API, LLM outputs, DB JSONB)
        └── templates/            # Deterministic fallback incident tickets & Markdown export
```


## 3. Database Architecture, Indexing & RLS Policies (Supabase PostgreSQL 16)

All timestamps use timestamptz (UTC). All tenant-owned records enforce Row-Level Security (RLS) via a SECURITY DEFINER membership helper so cross-tenant queries return zero rows even if an application query omits a WHERE workspace_id filter.


### 3.1 Production SQL Schema Blueprint

```
-- Extensions
create extension if not exists "pgcrypto";
create extension if not exists "pg_cron";

-- 1. Workspaces & Billing State
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  owner_user_id uuid not null references auth.users(id),
  plan_tier text not null default 'free' check (plan_tier in ('free', 'site', 'agency', 'scale')),
  billing_status text not null default 'active' check (billing_status in ('active', 'past_due', 'canceled', 'paused')),
  past_due_since timestamptz,
  billing_updated_at timestamptz default now(),
  paddle_customer_id text unique,
  paddle_subscription_id text unique,
  slack_webhook_url_enc text, -- AES-256-GCM encrypted
  digest_timezone text not null default 'UTC',
  digest_day_hour text not null default 'MON_08',
  brand_logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Workspace Multi-User Membership (Agency / Scale RBAC)
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- 3. Monitored Domains
create table public.domains (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  hostname text not null,
  is_paused_by_plan boolean not null default false,
  custom_user_agent text,
  custom_header_key text,
  custom_header_val_enc text, -- AES-256-GCM encrypted
  webhook_token_hash text,    -- SHA-256 hex digest of sg_wh_* token
  last_webhook_triggered_at timestamptz,
  public_status_enabled boolean not null default false,
  public_status_slug text,
  status_passcode_hash text,  -- scrypt/argon2 hash for optional 6-char passcode
  last_health_score smallint check (last_health_score between 0 and 100),
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, hostname),
  unique (workspace_id, public_status_slug)
);

-- 4. Multi-Step Journeys & Baseline Assertions
create table public.journeys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  domain_id uuid not null references public.domains(id) on delete cascade,
  name text not null,
  start_url text not null,
  proxy_region text not null default 'eu' check (proxy_region in ('eu', 'us', 'uk')),
  steps_json jsonb not null,          -- validated array (1..6 steps)
  baseline_assertions jsonb not null, -- locked vendor/param/consent rules
  schedule_preset text not null default 'daily_06' check (schedule_preset in ('daily_06', 'every_12h', 'every_6h')),
  schedule_slot_minute smallint not null default floor(random() * 60), -- staggers browser load
  next_run_at timestamptz not null default now(),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Audit & Journey Execution Runs
create table public.audit_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  domain_id uuid references public.domains(id) on delete cascade,
  journey_id uuid references public.journeys(id) on delete set null,
  public_slug text unique, -- 12-char NanoID for free/shared audits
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
  selector_heal_log jsonb default '[]'::jsonb,
  r2_artifact_key text,
  duration_ms integer,
  expires_at timestamptz, -- +7 days for free_audit; NULL when claimed/paid
  created_at timestamptz not null default now()
);

-- 6. Confirmed Incidents & AI Remediation Tickets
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

-- 7. Paddle Webhook Idempotency & Anonymous IP Rate Limits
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

-- High-Leverage Indexes
create index idx_journeys_scheduler on public.journeys (next_run_at) where is_active = true;
create index idx_runs_domain_created on public.audit_runs (domain_id, created_at desc);
create index idx_runs_expires on public.audit_runs (expires_at) where expires_at is not null;
create index idx_incidents_open_dedupe on public.incidents (journey_id, category) where status in ('open', 'muted');
create index idx_incidents_ws_status on public.incidents (workspace_id, status, created_at desc);
```


### 3.2 Row-Level Security (RLS) Enforcement Pattern

```
create or replace function public.is_workspace_member(ws_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = ws_id and user_id = auth.uid()
  );
$$;

alter table public.workspaces enable row level security;
alter table public.domains enable row level security;
alter table public.journeys enable row level security;
alter table public.audit_runs enable row level security;
alter table public.incidents enable row level security;

-- Example tenant isolation policy (applied identically to domains, journeys, audit_runs, incidents)
create policy "tenant_read_domains" on public.domains
  for select using (public.is_workspace_member(workspace_id));

create policy "tenant_write_domains" on public.domains
  for all using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
```


## 4. Synthetic Browser Engine & Worker Runtime Spec


### 4.1 Concurrency, Session Hygiene & Hard Timeouts

Cloudflare Browser Run bills by active browser-hour and caps at 200 concurrent sessions with a 3-new-instances/sec burst rate. To prevent runaway costs or zombie sessions:

- Strict Lifecycle Guard: Every worker execution wraps browser creation inside an AbortController (30,000ms hard ceiling for 3-state public audits; 45,000ms for 6-step paid journeys) and enforces unconditional teardown:  TypeScript const browser = await playwright.launch(env.MYBROWSER); try {   // Execute isolated BrowserContexts } finally {   await browser.close().catch(() => {}); }
Strict Lifecycle Guard: Every worker execution wraps browser creation inside an AbortController (30,000ms hard ceiling for 3-state public audits; 45,000ms for 6-step paid journeys) and enforces unconditional teardown:

```
const browser = await playwright.launch(env.MYBROWSER);
try {
  // Execute isolated BrowserContexts
} finally {
  await browser.close().catch(() => {});
}
```

- Staggered Cron Sharding: Each journey is assigned a random schedule_slot_minute (0–59) on creation. pg_cron dispatches in 15-minute windows, and Cloudflare Queue consumer max_concurrency is capped at 40 for scheduled jobs—permanently reserving headroom for instant public PLG audits and deploy webhooks.
- Context Isolation: The 3-state audit reuses one launched Browser process across three fresh browser.newContext() instances (PRE_CONSENT, REJECT_ALL, ACCEPT_ALL). Each context starts with zero cookies, empty storage, and viewport: { width: 1440, height: 900 }, cutting cold-launch overhead by ~65% while maintaining strict storage isolation.

### 4.2 SSRF Defense-in-Depth (Pre-Flight + Redirect Interception)

Checking DNS only on the initial user-submitted URL is vulnerable to HTTP 302 redirects pointing to internal metadata endpoints ([http://169.254.169.254/latest/meta-data](http://169.254.169.254/latest/meta-data)). SignalGuard enforces a two-layer defense:

- Layer 1 (API Pre-Flight): Parse URL via WHATWG URL, allow only http:/https:, disallow raw IPv4/IPv6 literals, resolve DNS via DoH (Cloudflare 1.1.1.1/dns-query), and reject any A/AAAA record within 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, ::1, fc00::/7, or fe80::/10.
- Layer 2 (Playwright Runtime Route Guard): Attach await context.route('**/*', ...) on every browser context. Inspect every top-level navigation and redirect (route.request().isNavigationRequest()), re-validating hostnames against the private-IP blocklist and aborting blocked sub-requests immediately with route.abort('blockedbyclient').

### 4.3 Network Telemetry Parser & Synchronous PII Scrubber (@signalguard/core)

- GA4 Batched POST Splitting: GA4 routinely batches multiple events into a single POST /g/collect body separated by \r\n (where shared params like tid, gcs, gcd sit in the URL query string and per-event params like en=add_to_cart sit on each body line). The parser merges URL query params with each newline-delimited body record to produce atomic event objects.
- First-Party sGTM Support: Match any hostname whose path ends in /g/collect (or /mp/collect) and carries v=2 plus tid=G-, tagging endpoint_type: "first_party_sgtm".
- Consent Mode v2 Decoder:  gcs: Exact lookup against { G100, G101, G110, G111 }.  gcd: Regex /^11([a-z])\d([a-z])\d([a-z])\d([a-z])\d/i mapping [ad_storage, analytics_storage, ad_user_data, ad_personalization] across { l, p, q, r, t, u, v, n }.
Consent Mode v2 Decoder:

- gcs: Exact lookup against { G100, G101, G110, G111 }.
- gcd: Regex /^11([a-z])\d([a-z])\d([a-z])\d([a-z])\d/i mapping [ad_storage, analytics_storage, ad_user_data, ad_personalization] across { l, p, q, r, t, u, v, n }.
- Synchronous Zero-PII Redaction Gate: Before any payload leaves the Cloudflare Worker or writes to Postgres/R2, run a recursive walk across all URL query strings, POST bodies, cookies (store cookie names, domains, and expiry flags only—never raw cookie values), and window.dataLayer objects:  Replace values of sensitive keys (/^(em|ph|fn|ln|ct|st|zp|db|ge|email|phone|user_email|ud\[.*\]|user_data\..*|sha256_.*|external_id)$/i) with "[REDACTED_PII]".  Scrub any string value matching RFC-like email patterns or 10+ consecutive digits (excluding Unix timestamps and known Pixel IDs) with "[REDACTED_PII]".
Synchronous Zero-PII Redaction Gate: Before any payload leaves the Cloudflare Worker or writes to Postgres/R2, run a recursive walk across all URL query strings, POST bodies, cookies (store cookie names, domains, and expiry flags only—never raw cookie values), and window.dataLayer objects:

- Replace values of sensitive keys (/^(em|ph|fn|ln|ct|st|zp|db|ge|email|phone|user_email|ud\[.*\]|user_data\..*|sha256_.*|external_id)$/i) with "[REDACTED_PII]".
- Scrub any string value matching RFC-like email patterns or 10+ consecutive digits (excluding Unix timestamps and known Pixel IDs) with "[REDACTED_PII]".

### 4.4 WAF & Out-of-Stock (OOS) Classifiers

Before evaluating failure assertions on any page load:

- WAF Signature Check: Trigger waf_blocked if main document HTTP status is 403, 429, or 503 paired with challenge headers (cf-mitigated: challenge, server: AkamaiGHost) OR DOM matches #challenge-running, iframe[src*="challenges.cloudflare.com"], .cf-turnstile, or title matching /just a moment|attention required|access denied/i.
- OOS Pre-Check (E-Commerce Journeys): When executing a click step whose natural_desc references cart/checkout actions, verify the resolved element is not disabled, aria-disabled="true", or matching /sold out|out of stock|unavailable|notify me/i. If matched, halt cleanly with status blocked_oos.

## 5. AI Orchestration, Cost Guardrails & Fallback Engine

SignalGuard uses GPT-6.1 Terra ($1.00 input / $5.00 output per 1M tokens) strictly as a structured-output reasoning microservice—never as a conversational loop.


| Invocation Trigger | Frequency Cap | Max Input Budget | Timeout & Retry | Fallback Behavior on LLM Failure |
| --- | --- | --- | --- | --- |
| 1. Journey Dry-Run Calibration | User-initiated setup only (max 10 calibrations/workspace/hr) | Pruned interactive DOM capped at 12,000 chars (~3,000 tokens) | 8,000ms, 1 retry | Surface manual CSS selector input box for the specific step. |
| 2. Single-Pass Selector Self-Heal | Max 1 LLM call per broken step per scheduled run | Failed selectors + fresh 12,000-char pruned DOM | 8,000ms, 0 retries | Abort journey as error (JOURNEY_STEP_UNREACHABLE); do not mark pixel broken. |
| 3. Confirmed Incident Triage | Strictly 1 call per newly opened incident (post-60s retry) | Sanitized Before/After JSON diff + decoded gcs/gcd + last 15 console errors (~2,500 tokens) | 8,000ms, 1 retry | Populate incident with deterministic per-category Markdown template (ai_fallback_used = true) so Slack/Email alerts fire on time. |

- Pruned DOM Extractor Spec: Injected via page.evaluate() inside Playwright; traverses visible elements (offsetWidth > 0 && offsetHeight > 0) matching interactive selectors (a, button, input, select, textarea, [role="button"], [role="link"], [onclick]), serializing only { tag, id, name, role, testid, ariaLabel, placeholder, text: text.slice(0, 80), disabled, cssPath }, stopping cleanly at 12,000 characters.

## 6. Security, Cryptography & Compliance Engineering

- Application-Level Secret Envelope Encryption: Sensitive customer credentials (workspaces.slack_webhook_url_enc, domains.custom_header_val_enc) are encrypted prior to PostgreSQL storage using AES-256-GCM with a 96-bit random IV per write and a 256-bit DATA_ENCRYPTION_KEY stored in Vercel/Cloudflare Secrets (version-prefixed as v1:{iv_b64}:{tag_b64}:{cipher_b64} for zero-downtime key rotation).
- Constant-Time Token & Webhook Verification:  Paddle Billing: Verify Paddle-Signature (ts=...;h1=...) via HMAC-SHA256 against raw request body bytes, rejecting timestamps older than 5 minutes (replay protection) and comparing digests via crypto.timingSafeEqual.  CI/CD Deploy Webhooks (sg_wh_*): Generated as 32 cryptographically random bytes encoded in base62 (sg_wh_...), displayed once to the user on creation/rotation, and stored strictly as SHA-256 hashes (domains.webhook_token_hash).  Internal Worker Callbacks: Authenticated via X-SG-Signature HMAC-SHA256 over ${timestamp}.${rawBody} using shared INTERNAL_CALLBACK_SECRET.
Constant-Time Token & Webhook Verification:

- Paddle Billing: Verify Paddle-Signature (ts=...;h1=...) via HMAC-SHA256 against raw request body bytes, rejecting timestamps older than 5 minutes (replay protection) and comparing digests via crypto.timingSafeEqual.
- CI/CD Deploy Webhooks (sg_wh_*): Generated as 32 cryptographically random bytes encoded in base62 (sg_wh_...), displayed once to the user on creation/rotation, and stored strictly as SHA-256 hashes (domains.webhook_token_hash).
- Internal Worker Callbacks: Authenticated via X-SG-Signature HMAC-SHA256 over ${timestamp}.${rawBody} using shared INTERNAL_CALLBACK_SECRET.
- Status Page Passcode Cookies: Passcodes are hashed with scrypt + per-domain salt. Successful unlock issues an HttpOnly, Secure, SameSite=Lax, 24-hour HMAC-signed token scoped strictly to domain_id (cookie name sg_status_access_{domain_id}).
- R2 Security: Cloudflare R2 buckets are 100% private (no public bucket listing). Next.js serves screenshots via short-lived (15-minute) pre-signed R2 URLs or an authenticated image proxy route after checking RLS/public slug authorization.

## 7. Observability, Alerting & CI/CD Standards

- Structured Telemetry: Emit single-line JSON logs containing request_id, workspace_id, domain_id, run_id, duration_ms, and status to Vercel Log Drains / Cloudflare Logpush.
- Operational SLOs & Internal Alarms:  Public audit P95 latency under 25,000ms; median under 15,000ms.  Cloudflare Worker internal error rate alarm: alert founder Slack channel if status = 'error' exceeds 5% over any rolling 15-minute window or if Cloudflare DLQ depth exceeds 10 messages.
Operational SLOs & Internal Alarms:

- Public audit P95 latency under 25,000ms; median under 15,000ms.
- Cloudflare Worker internal error rate alarm: alert founder Slack channel if status = 'error' exceeds 5% over any rolling 15-minute window or if Cloudflare DLQ depth exceeds 10 messages.
- CI/CD Quality Gates (GitHub Actions):  Every PR: pnpm typecheck, eslint, and vitest suite validating 100% branch coverage on @signalguard/core (gcs/gcd truth tables, GA4 batched POST splitting, PII scrubber edge cases, SSRF IP ranges, health-score deductions).  Weekly Scheduled Canary (Sundays 04:00 UTC): Run live Playwright integration tests against 10 public reference CMP demo pages (Cookiebot, OneTrust, Usercentrics, Complianz, CookieYes, etc.) to catch CMP DOM drift proactively and auto-open a GitHub Issue on selector regression.
CI/CD Quality Gates (GitHub Actions):

- Every PR: pnpm typecheck, eslint, and vitest suite validating 100% branch coverage on @signalguard/core (gcs/gcd truth tables, GA4 batched POST splitting, PII scrubber edge cases, SSRF IP ranges, health-score deductions).
- Weekly Scheduled Canary (Sundays 04:00 UTC): Run live Playwright integration tests against 10 public reference CMP demo pages (Cookiebot, OneTrust, Usercentrics, Complianz, CookieYes, etc.) to catch CMP DOM drift proactively and auto-open a GitHub Issue on selector regression.

# Part II: REST, SSE & Webhook API Specification (v1.0)


## 1. Global API Conventions

- Control Plane Base URL: [https://signalguard.dev/api/v1](https://signalguard.dev/api/v1)
- SSE Streaming Edge Base URL: [https://stream.signalguard.dev/v1](https://stream.signalguard.dev/v1)
- Content Type: application/json; charset=utf-8 (except SSE endpoints returning text/event-stream).
- Timestamps: ISO-8601 UTC strings (2026-12-14T12:30:00.000Z).
- Request Tracing: Every response includes X-Request-Id: req_{nanoid} for support and log correlation.

### Authentication Schemes


| Scheme Name | Header / Mechanism | Used By |
| --- | --- | --- |
| SessionAuth | Supabase Auth Cookie or Authorization: Bearer {supabase_jwt} | All authenticated dashboard endpoints (/domains, /journeys, /incidents). |
| TurnstileAuth | Request body field turnstile_token + IP sliding-window check | Anonymous public audit creation (POST /audits/public). |
| StreamToken | Query parameter ?token={hmac_jwt} (120s TTL, bound to audit_id) | Cloudflare Worker SSE streaming (GET /audits/{id}/stream). |
| DeployBearer | Authorization: Bearer sg_wh_{secret} | CI/CD deploy webhook (POST /webhooks/trigger/{domain_id}). |
| PaddleHMAC | Paddle-Signature: ts={unix};h1={hmac_sha256} | Paddle Billing webhook (POST /webhooks/paddle). |
| WorkerHMAC | X-SG-Timestamp + X-SG-Signature | Cloudflare Worker → Next.js completion callback. |


### Standard Error Envelope

All 4xx and 5xx responses return a uniform machine-readable envelope:

```
{
  "error": {
    "code": "PLAN_DOMAIN_LIMIT_REACHED",
    "message": "Your Site plan supports up to 1 monitored domain. Upgrade to Agency to monitor up to 10 domains.",
    "details": {
      "current_count": 1,
      "plan_limit": 1,
      "required_tier": "agency"
    },
    "request_id": "req_9f8a7b6c5d4e"
  }
}
```


### Rate Limit Response Headers

Included on rate-limited endpoints (POST /audits/public, POST /journeys/{id}/run, POST /webhooks/trigger/{domain_id}):

- X-RateLimit-Limit: Max allowed requests in window.
- X-RateLimit-Remaining: Remaining requests in current window.
- Retry-After: Seconds until next allowed request (returned on HTTP 429).

## 2. Public PLG Audit & SSE Endpoints


### 2.1 Initiate Unauthenticated 3-State Audit

POST /api/v1/audits/public · Auth: TurnstileAuth (or SessionAuth to bypass 5/hr anonymous cap for paid tiers)

Request Body:

```
{
  "target_url": "https://example-store.com/products/sneaker",
  "turnstile_token": "0.xYzTurnstileToken...",
  "region": "eu"
}
```

Validation: target_url required (public HTTP/HTTPS, max 2048 chars); region optional ("eu" | "us", default "eu").

Response (202 Accepted):

```
{
  "audit_id": "a9c3e1b2-4f5a-4d6e-8c9a-1b2c3d4e5f6a",
  "public_slug": "k8Vm2pQ9xL4n",
  "status": "queued",
  "stream_url": "https://stream.signalguard.dev/v1/audits/a9c3e1b2-4f5a-4d6e-8c9a-1b2c3d4e5f6a/stream?token=eyJ...",
  "report_url": "https://signalguard.dev/audit/k8Vm2pQ9xL4n"
}
```

Errors: 400 ERR_INVALID_URL, 400 ERR_BLOCKED_TARGET_HOST, 403 ERR_TURNSTILE_FAILED, 429 ERR_RATE_LIMIT_EXCEEDED.


### 2.2 Live Progressive Audit Stream (SSE)

GET [https://stream.signalguard.dev/v1/audits/](https://stream.signalguard.dev/v1/audits/){audit_id}/stream?token={hmac_jwt} · Auth: StreamToken

Response (200 OK, Content-Type: text/event-stream):
Emits keep-alive comments (: ping) every 5 seconds plus typed JSON events:

```
event: phase
data: {"step":1,"code":"BROWSER_LAUNCHED","label":"Launching isolated EU headless browser","elapsed_ms":940}

event: phase
data: {"step":2,"code":"PRE_CONSENT_DONE","label":"Inspecting Pre-Consent network requests & cookies","elapsed_ms":4820,"cmp_detected":"Cookiebot"}

event: phase
data: {"step":3,"code":"REJECT_ALL_DONE","label":"Executing Reject All on Cookiebot","elapsed_ms":9110}

event: phase
data: {"step":4,"code":"ACCEPT_ALL_DONE","label":"Executing Accept All & reading dataLayer","elapsed_ms":14250}

event: result
data: {"audit_id":"a9c3e1b2-...","public_slug":"k8Vm2pQ9xL4n","status":"failed","health_score":45,"duration_ms":14890}
```

Terminal Error Event (event: error): {"code":"ERR_AUDIT_TIMEOUT","message":"Site responded too slowly to audit—try again."}


### 2.3 Retrieve Public Shareable Audit Report

GET /api/v1/audits/public/{slug} · Auth: None (ISR Edge Cached; returns X-Robots-Tag: noindex, nofollow)

Response (200 OK):

```
{
  "audit_id": "a9c3e1b2-4f5a-4d6e-8c9a-1b2c3d4e5f6a",
  "public_slug": "k8Vm2pQ9xL4n",
  "target_url": "https://example-store.com/products/sneaker",
  "hostname": "example-store.com",
  "proxy_region": "eu",
  "status": "failed",
  "health_score": 45,
  "cmp_detected": "Cookiebot",
  "created_at": "2026-12-14T12:15:00.000Z",
  "expires_at": "2026-12-21T12:15:00.000Z",
  "consent_results": {
    "pre_consent": {
      "state": "completed",
      "cookies_set": ["_fbp", "_ga"],
      "events": [
        {
          "vendor": "meta_pixel",
          "tag_id": "123456789012345",
          "event_name": "PageView",
          "event_id": null,
          "params": { "dl": "https://example-store.com/products/sneaker" },
          "violation": "CRITICAL_PRE_CONSENT_LEAK"
        }
      ],
      "consent_mode_v2": {
        "gcs": "G111",
        "gcd": "11t1t1t1t5",
        "decoded": {
          "ad_storage": "granted_default",
          "analytics_storage": "granted_default",
          "ad_user_data": "granted_default",
          "ad_personalization": "granted_default"
        }
      }
    },
    "reject_all": { "state": "completed", "cookies_set": ["_fbp"], "events": [] },
    "accept_all": { "state": "completed", "cookies_set": ["_fbp", "_ga"], "events": [] }
  },
  "findings": [
    {
      "code": "CRITICAL_PRE_CONSENT_LEAK",
      "severity": "critical",
      "vendor": "meta_pixel",
      "deduction": -35,
      "summary": "Meta Pixel (123456789012345) fired PageView prior to consent interaction."
    },
    {
      "code": "CONSENT_MODE_V2_MISCONFIG",
      "severity": "critical",
      "vendor": "ga4",
      "deduction": -20,
      "summary": "GA4 fired with gcs=G111 (default granted) before user interacted with Cookiebot."
    }
  ],
  "ai_fix_preview": {
    "unlocked_issue_index": 0,
    "locked_remaining_count": 1,
    "executive_impact": "Meta Pixel is transmitting user visits before Cookiebot consent, creating GDPR exposure.",
    "remediation_steps": [
      "Open GTM and locate your Meta Pixel Base Tag.",
      "Under Advanced Settings -> Consent Settings, require 'ad_storage' before firing."
    ],
    "code_or_gtm_snippet": "gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });"
  }
}
```

Errors: 404 ERR_AUDIT_NOT_FOUND, 410 ERR_AUDIT_EXPIRED (includes { "hostname": "example-store.com" } so UI renders the 1-click re-scan CTA).


## 3. Domain Management & WAF Configuration Endpoints


### 3.1 List Workspace Domains (Fleet Overview)

GET /api/v1/domains · Auth: SessionAuth

Response (200 OK):

```
{
  "plan_limits": { "used_domains": 4, "max_domains": 10, "plan_tier": "agency" },
  "domains": [
    {
      "id": "dom_01",
      "hostname": "acmeshop.com",
      "is_paused_by_plan": false,
      "last_health_score": 100,
      "last_verified_at": "2026-12-14T06:14:22.000Z",
      "active_journeys_count": 3,
      "open_incidents_count": 0,
      "public_status_enabled": true,
      "public_status_url": "https://signalguard.dev/status/apex-agency/acmeshop",
      "uptime_30d": [
        { "date": "2026-12-14", "status": "passed", "runs": 3 }
      ]
    }
  ]
}
```


### 3.2 Add Monitored Domain

POST /api/v1/domains · Auth: SessionAuth

Request Body:

```
{
  "hostname": "acmeshop.com",
  "custom_user_agent": "SignalGuard-Monitor/1.0 (+acmeshop)",
  "custom_header_key": "X-SignalGuard-Monitor",
  "custom_header_val": "whitelist-secret-9921",
  "claim_audit_slug": "k8Vm2pQ9xL4n"
}
```

Behavior: Normalizes hostname to lowercase FQDN, checks tier domain quota, encrypts custom_header_val via AES-256-GCM, optionally claims claim_audit_slug (clearing its 7-day expires_at), and returns 201 Created (masking custom_header_val in responses as "••••9921").
Errors: 403 PLAN_DOMAIN_LIMIT_REACHED, 409 ERR_DUPLICATE_DOMAIN, 422 ERR_FORBIDDEN_HEADER.


### 3.3 Update Domain Settings & Public Status Page

PATCH /api/v1/domains/{domain_id} · Auth: SessionAuth

Request Body (Partial Update):

```
{
  "public_status_enabled": true,
  "public_status_slug": "acmeshop",
  "status_passcode": "482910",
  "custom_header_key": "X-SignalGuard-Monitor",
  "custom_header_val": "new-secret-value"
}
```

Errors: 403 FEATURE_REQUIRES_AGENCY_TIER, 409 ERR_SLUG_TAKEN, 422 ERR_FORBIDDEN_HEADER.


### 3.4 Rotate CI/CD Deploy Webhook Token

POST /api/v1/domains/{domain_id}/webhook-token/rotate · Auth: SessionAuth (agency / scale only)

Response (200 OK):

```
{
  "domain_id": "dom_01",
  "webhook_url": "https://signalguard.dev/api/v1/webhooks/trigger/dom_01",
  "bearer_token": "sg_wh_9xKp2mN4vQ8rT1wZ6yB3cF5hJ7lP0sD2",
  "note": "Copy this token now. It will not be displayed again."
}
```


## 4. Plain-English Journey & Calibration Endpoints


### 4.1 Dry-Run Journey Calibration

POST /api/v1/journeys/calibrate · Auth: SessionAuth

Request Body:

```
{
  "domain_id": "dom_01",
  "start_url": "https://acmeshop.com/products/running-shoe",
  "proxy_region": "eu",
  "steps": [
    { "order": 1, "natural_desc": "Click Accept All on the cookie banner" },
    { "order": 2, "natural_desc": "Click Add to Cart button" },
    { "order": 3, "natural_desc": "Click Proceed to Checkout in cart drawer" }
  ]
}
```

Response (202 Accepted):

```
{
  "calibration_run_id": "run_cal_8821",
  "stream_url": "https://stream.signalguard.dev/v1/audits/run_cal_8821/stream?token=eyJ..."
}
```

Stream Output (event: calibration_complete): Returns compiled primary_selector, fallback_selector, pre-signed R2 step screenshot URLs, and discovered vendor events per step for user baseline locking.


### 4.2 Save & Activate Journey with Locked Baseline Schema

POST /api/v1/journeys · Auth: SessionAuth

Request Body:

```
{
  "domain_id": "dom_01",
  "name": "Shopify Add-to-Cart & Checkout",
  "start_url": "https://acmeshop.com/products/running-shoe",
  "proxy_region": "eu",
  "schedule_preset": "daily_06",
  "steps_json": [
    {
      "order": 1,
      "natural_desc": "Click Accept All on the cookie banner",
      "action": "click",
      "primary_selector": "#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll",
      "fallback_selector": "button:has-text('Accept all')",
      "input_value": null
    },
    {
      "order": 2,
      "natural_desc": "Click Add to Cart button",
      "action": "click",
      "primary_selector": "button[name='add']",
      "fallback_selector": "button:has-text('Add to cart')",
      "input_value": null
    }
  ],
  "baseline_assertions": [
    {
      "step_order": 2,
      "consent_state": "accept_all",
      "vendor": "meta_pixel",
      "tag_id": "123456789012345",
      "event_name": "AddToCart",
      "required_params": [
        { "key": "value", "rule": "numeric_gt_zero" },
        { "key": "currency", "rule": "iso_4217" },
        { "key": "event_id", "rule": "non_empty_string" }
      ],
      "max_fires": 1,
      "forbidden": false
    }
  ]
}
```

Response (201 Created): Full persisted journey object with computed next_run_at.
Errors: 403 PLAN_JOURNEY_LIMIT_REACHED, 403 FEATURE_REGION_LOCKED, 422 ERR_STEPS_RANGE, 422 ERR_INVALID_SCHEDULE.


### 4.3 Trigger Manual Verification Run

POST /api/v1/journeys/{journey_id}/run · Auth: SessionAuth · Rate Limit: 1 manual run per journey per 2 minutes.

Response (202 Accepted): { "run_id": "run_9941", "status": "queued" }


## 5. Incident Triage & Remediation Endpoints


### 5.1 Get Incident Details & Before/After Payload Diff

GET /api/v1/incidents/{incident_id} · Auth: SessionAuth

Response (200 OK):

```
{
  "id": "inc_7712",
  "domain": { "id": "dom_01", "hostname": "acmeshop.com" },
  "journey": { "id": "jrn_04", "name": "Shopify Add-to-Cart & Checkout" },
  "severity": "critical",
  "category": "param_drop",
  "status": "open",
  "verified_across_runs": 2,
  "retry_interval_seconds": 60,
  "created_at": "2026-12-14T06:16:12.000Z",
  "ticket": {
    "executive_impact": "Meta Advantage+ stopped receiving numeric value and currency parameters on AddToCart events.",
    "technical_root_cause": "On step 2, facebook.com/tr fired ev=AddToCart without cd[value] or cd[currency]; window.dataLayer pushed ecommerce.items without top-level value.",
    "remediation_steps": [
      "Open GTM Variable 'DLV - Ecommerce Value' and verify path matches 'ecommerce.value'.",
      "Confirm Shopify theme 'add-to-cart.js' populates numeric value prior to pushing dataLayer event."
    ],
    "code_or_gtm_snippet": "window.dataLayer.push({ event: 'add_to_cart', ecommerce: { currency: 'USD', value: 129.00 } });",
    "markdown_export": "### [CRITICAL] Meta Pixel Parameter Drop on acmeshop.com\n...",
    "ai_fallback_used": false
  },
  "payload_diff": {
    "last_good_run_id": "run_8100",
    "failed_run_id": "run_8299",
    "before": { "vendor": "meta_pixel", "ev": "AddToCart", "cd[value]": "129.00", "cd[currency]": "USD", "eid": "atc_9912" },
    "after": { "vendor": "meta_pixel", "ev": "AddToCart", "cd[value]": null, "cd[currency]": null, "eid": "atc_9944" }
  }
}
```


### 5.2 Mute or Unmute Incident

PATCH /api/v1/incidents/{incident_id} · Auth: SessionAuth

Request Body: { "status": "muted" } (sets muted_until = now() + 7 days) or { "status": "open" }.
Response (200 OK): Updated incident status object.


## 6. Agency Branded Status Page Endpoints


### 6.1 Fetch Public Client Status Data

GET /api/v1/status/{workspace_slug}/{client_slug} · Auth: None (or sg_status_access_{domain_id} cookie if passcode-protected)

Response (200 OK — Data-Minimized Projection):

```
{
  "agency": { "name": "Apex Growth Partners", "brand_logo_url": "https://cdn.signalguard.dev/logos/apex.webp" },
  "domain": {
    "hostname": "acmeshop.com",
    "overall_status": "healthy",
    "last_verified_at": "2026-12-14T06:14:22.000Z",
    "regions": ["eu", "us"]
  },
  "journeys": [
    {
      "name": "Shopify Add-to-Cart & Checkout",
      "uptime_30d": [{ "date": "2026-12-14", "status": "passed", "runs_passed": 3, "runs_total": 3 }]
    }
  ]
}
```

Locked Response (401 Unauthorized when passcode required): { "passcode_required": true, "agency": { "name": "Apex Growth Partners", "brand_logo_url": "..." } }


### 6.2 Unlock Passcode-Protected Status Page

POST /api/v1/status/{workspace_slug}/{client_slug}/unlock · Rate Limit: 10 attempts / 15 min / IP.

Request Body: { "passcode": "482910" }
Response (200 OK): Sets Set-Cookie: sg_status_access_{domain_id}=...; HttpOnly; Secure; SameSite=Lax; Max-Age=86400; Path=/ and returns { "unlocked": true }.


## 7. External & Internal Webhook Specifications


### 7.1 CI/CD Deploy Trigger Webhook

POST /api/v1/webhooks/trigger/{domain_id} · Auth: DeployBearer (Authorization: Bearer sg_wh_...)

Request Body (Optional):

```
{
  "commit_sha": "a1b2c3d",
  "deploy_env": "production"
}
```

Constraints:

- Requires workspace plan_tier in ['agency', 'scale'] and billing_status !== 'canceled'.
- Enforces 10-minute per-domain cooldown (429 with Retry-After) and fair-use cap of 10 triggers / domain / 24h.
Response (202 Accepted):

```
{
  "domain_id": "dom_01",
  "triggered_run_ids": ["run_wh_101", "run_wh_102"],
  "cooldown_seconds": 600
}
```


### 7.2 Paddle Billing MoR Webhook

POST /api/v1/webhooks/paddle · Auth: PaddleHMAC

Processing Algorithm:

- Verify Paddle-Signature HMAC-SHA256 against raw request bytes (401 on mismatch).
- Check paddle_events_processed by event_id; if already present, return 200 { "received": true, "duplicate": true }.
- Compare occurred_at against workspaces.billing_updated_at; if stale, record event ID and return 200 { "received": true, "ignored_stale": true }.
- Atomically update workspaces.plan_tier, billing_status, and past_due_since inside a PostgreSQL transaction, applying non-destructive domain soft-locking (is_paused_by_plan = true on newest excess domains) on downgrade.
- Return 200 { "received": true }.

### 7.3 Internal Cloudflare Worker Completion Callback

POST /api/v1/internal/worker/callback · Auth: WorkerHMAC

Request Body (Abbreviated):

```
{
  "run_id": "a9c3e1b2-4f5a-4d6e-8c9a-1b2c3d4e5f6a",
  "status": "failed",
  "health_score": 45,
  "cmp_detected": "Cookiebot",
  "duration_ms": 14890,
  "r2_artifact_key": "runs/2026/12/14/a9c3e1b2.json.gz",
  "consent_results": {},
  "findings_json": [],
  "selector_heal_log": []
}
```

Server Side Effects: Persists sanitized run results, updates domains.last_health_score, triggers Next.js revalidatePath('/audit/' + public_slug), evaluates incident state machine (enqueueing 60s confirmation retry or invoking GPT-6.1 Terra + Slack/Resend alerts on confirmed failures), and logs PostHog server events.


## 8. Deterministic Error Code Registry


| Error Code | HTTP Status | Trigger Condition | Frontend / Caller Handling |
| --- | --- | --- | --- |
| ERR_INVALID_URL | 400 | Malformed URL, non-HTTP(S) scheme, or exceeds 2,048 chars. | Inline input error under URL field. |
| ERR_BLOCKED_TARGET_HOST | 400 | Host resolves to loopback, RFC1918, or cloud metadata IP. | Inline security error: "Enter a publicly reachable domain." |
| ERR_TURNSTILE_FAILED | 403 | Invalid or expired Cloudflare Turnstile token. | Silently reset Turnstile widget and prompt retry. |
| PLAN_DOMAIN_LIMIT_REACHED | 403 | Workspace at max active domains for current tier. | Open Paddle upgrade drawer highlighting next tier. |
| PLAN_JOURNEY_LIMIT_REACHED | 403 | Workspace at max active scheduled journeys. | Open Paddle upgrade drawer. |
| FEATURE_REQUIRES_AGENCY_TIER | 403 | Site/Free workspace accessed deploy webhooks or branded status pages. | Render contextual Agency ($99/mo) upsell modal. |
| ERR_DUPLICATE_DOMAIN | 409 | Hostname already exists inside workspace_id. | Redirect link to existing domain settings. |
| ERR_AUDIT_EXPIRED | 410 | Free public audit older than 7 days (now() > expires_at). | Render clean expired view with pre-filled 1-click re-scan button. |
| ERR_STEPS_RANGE | 422 | Journey contains 0 steps or more than 6 steps. | Highlight step editor constraint (1–6 steps). |
| ERR_FORBIDDEN_HEADER | 422 | Custom WAF header uses Host, Authorization, Cookie, or invalid chars. | Inline validation under WAF header field. |
| ERR_RATE_LIMIT_EXCEEDED | 429 | Anonymous IP exceeded 5 audits/hr OR deploy webhook within 10m cooldown. | Read Retry-After header and render live countdown timer. |
| ERR_AUDIT_TIMEOUT | 504 | Target site exceeded 30s headless execution ceiling. | Offer one-click retry or switch proxy exit region (EU/US). |
