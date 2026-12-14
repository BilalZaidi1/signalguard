# Product Requirements Document (PRD): SignalGuard (v1.0 MVP)


| Field | Specification |
| --- | --- |
| Product Name | SignalGuard (signalguard.dev) |
| Document Owner | Chief Product Officer |
| Status | Approved for 48-Hour Validation Gate & 4-Week MVP Build |
| Target Release | v1.0 Public Launch (4 Weeks Post-Validation) |
| Business Model | Global Self-Serve B2B SaaS (Paddle Merchant of Record) |
| Primary Stack | Next.js (App Router), Tailwind CSS, Supabase, Cloudflare Browser Run & R2, GPT-6.1 Terra, Paddle, PostHog |


## 1. Executive Summary

SignalGuard is a zero-install, synthetic conversion-tag, ad-pixel, and privacy-consent monitor built for performance marketing agencies and DTC e-commerce brands. It runs automated daily user journeys (Landing Page, Add to Cart, Lead Form, Checkout) inside clean headless browser contexts across three privacy states (Pre-Consent, Reject All, and Accept All), detects broken attribution tags or illegal pre-consent tracking leaks, and uses AI to translate raw network payload diffs into developer-ready repair tickets.

Enterprise tag-governance incumbents (DataTrue, Privado AI, Monita, ObservePoint) price SMBs and boutique agencies out of the market at $208–$1,333+/month and impose heavy script-maintenance overhead. SignalGuard unbundles the highest-value 20% of enterprise observability into a self-serve $39–$199/month web application with a built-in product-led growth (PLG) acquisition engine: a zero-signup, 20-second homepage URL scanner that agencies use to audit prospects and close retainers.

90-Day Post-Launch Objectives:

- Revenue: Reach $5,000 MRR (~63 active paying accounts at $79 blended ARPU) with gross margins exceeding 85%.
- Organic Activation: Generate at least 1,500 monthly unauthenticated homepage audits, converting at least 12% to workspace signups and 18% of signups to paid plans.
- Retention: Maintain monthly net logo churn under 4% among Agency accounts by becoming the default Monday-morning tracking health check across client portfolios.

## 2. Problem Statement & Strategic Market Context


### The Core Failure Mode

Automated ad-bidding algorithms (Meta Advantage+, Google Performance Max, TikTok Smart Performance) rely entirely on accurate client- and server-side conversion telemetry. Yet routine storefront deployments—Shopify theme updates, Google Tag Manager (GTM) container publishes, or Consent Management Platform (CMP) script changes—silently break conversion tracking every week.

Because broken tracking throws zero visible storefront errors, brands routinely burn thousands of dollars in ad spend before noticing attribution collapse. Common silent failures include:

- Pre-Consent Privacy Leaks: Meta Pixel, TikTok Pixel, or GA4 firing prior to user interaction or continuing to fire after clicking "Reject All," creating GDPR and ePrivacy regulatory exposure.
- Consent Mode v2 Misfires: Misconfigured default/update states causing Google Ads and GA4 to drop conversion modeling or misclassify paid traffic as Direct.     Pavel Šabatka
- Payload & Deduplication Drift: Missing value, currency, or event_id parameters breaking Meta CAPI deduplication and inflating or zeroing out reported ROAS.

### Why Now & Why Not Raw LLMs

General AI assistants cannot spin up isolated headless browsers, interact with live Cookiebot or OneTrust banners, intercept outgoing network telemetry ([google-analytics.com/g/collect](https://google-analytics.com/g/collect), [facebook.com/tr](https://facebook.com/tr)), decode Google Consent Mode v2 query strings (gcs/gcd), or execute daily regression checks across 10 client domains with Slack alerting. SignalGuard puts deterministic Playwright network inspection at the core and restricts AI to two high-leverage jobs: self-healing brittle DOM selectors and converting network diffs into copy-paste GTM/code fixes.


## 3. Target Personas & Jobs-to-be-Done (JTBD)


| Persona | Profile | Primary Pain | Core Job-to-be-Done | Target Tier |
| --- | --- | --- | --- | --- |
| 1. Boutique Agency Owner / PPC-GTM Lead (Primary Buyer & Viral Distributor) | Runs a 2–15 person paid media or CRO agency managing 8–30 e-commerce/lead-gen clients. | Discovers broken client tracking only when a client complains about tanking ROAS; wastes billable hours inspecting DevTools manually. | "Alert me in Slack the minute a client's site deploy breaks a pixel or leaks consent—and give me a fast audit link to expose broken tracking when pitching new prospects." | Agency ($99/mo) or Scale ($199/mo) |
| 2. DTC E-Commerce Growth Manager (Secondary Buyer) | Manages $15K–$250K/mo in Meta & Google ad spend on Shopify, WooCommerce, or Webflow. | Developers push theme/app edits without warning marketing; cannot justify $600–$1,300/mo enterprise governance suites. | "Ensure my Add-to-Cart and Checkout events fire accurately with valid value/currency parameters every day without installing another heavy JS script." | Site ($39/mo) |
| 3. Agency Prospect / Client Executive (Viral Recipient) | Store founder or VP Marketing receiving a SignalGuard audit link or Monday status badge. | Distrusts attribution numbers and worries about EU cookie fines, but cannot read browser DevTools. | "Show me in plain English whether our ad tracking is healthy and compliant." | Converts via Agency or Self-Serve |


## 4. Product Scope & Explicit Non-Goals (v1.0 Guardrails)

To ship v1.0 in 4 weeks with zero architectural bloat, scope boundaries are strictly enforced.
   
Make My PRD


| In-Scope (v1.0 MVP) | Explicit Non-Goals (Deferred to v2.0+) |
| --- | --- |
| Zero-signup 3-state homepage/product-page URL audit (Pre-Consent, Reject All, Accept All). | Real-User Monitoring (RUM) JavaScript SDKs installed on customer production websites. |
| Network interception for GA4, Google Ads, Meta Pixel, TikTok Pixel, and window.dataLayer. | Full-site 10,000-page SEO/broken-link crawling. |
| Google Consent Mode v2 (gcs & gcd) parameter decoding. | Direct OAuth read/write mutation of customer GTM containers (AI outputs copy-paste instructions instead). |
| Top 25 global CMP banner detection & automated Reject/Accept clicks. | Live credit-card checkout submission (journeys stop at Checkout Initiation / Thank-You staging URLs). |
| Plain-English multi-step journey builder with AI selector generation & self-healing. | Automated Server-Side GTM (sGTM) container hosting or proxy routing. |
| Deterministic payload baseline diffing + retry-verified Slack & Email alerts. | Custom RBAC enterprise SSO/SAML or multi-currency billing outside Paddle. |
| AI root-cause diagnosis & developer fix tickets (GPT-6.1 Terra on anomalies only). | Mobile native app SDK (iOS/Android) attribution monitoring. |
| Shareable 7-day prospect audit links + Agency branded client status pages. | White-label custom domain mapping (audit.agency.com deferred to v1.1). |


## 5. Core User Flows & PLG Acquisition Architecture


### Flow A: Zero-Signup 20-Second Live Audit (Organic Acquisition Engine)

- Entry: Visitor lands on signalguard.dev (or a programmatic utility route such as /tools/consent-mode-v2-checker) and pastes any public URL. Zero signup or credit card required.
- Progressive Feedback (0–20s): UI streams real-time status checkpoints: Launching isolated EU/US browser → Inspecting Pre-Consent network hits → Clicking "Reject All" on detected CMP → Clicking "Accept All" → Decoding Consent Mode v2 & Pixel payloads.
- Diagnostic Report: Displays an executive Tracking & Consent Health Score (0–100) segmented into three clear columns (Pre-Consent, Reject All, Accept All), highlighting:  Critical Failures (Red): Marketing tags firing before consent or after Reject All; duplicate base pixels; missing Consent Mode v2 update signals.  Warnings (Amber): Missing event_id for CAPI deduplication; unrecognized CMP banner.  Passing Checks (Green): Verified tag IDs (G-XXXX, AW-XXXX, Meta Pixel ID) and valid gcs/gcd transitions.     CookieHub Docs
Diagnostic Report: Displays an executive Tracking & Consent Health Score (0–100) segmented into three clear columns (Pre-Consent, Reject All, Accept All), highlighting:

- Critical Failures (Red): Marketing tags firing before consent or after Reject All; duplicate base pixels; missing Consent Mode v2 update signals.
- Warnings (Amber): Missing event_id for CAPI deduplication; unrecognized CMP banner.
- Passing Checks (Green): Verified tag IDs (G-XXXX, AW-XXXX, Meta Pixel ID) and valid gcs/gcd transitions.     CookieHub Docs
- Conversion & Viral CTAs:  "Copy Shareable Audit Link (Active 7 Days)" — drives prospect outreach and Reddit/Slack sharing.  "Your homepage tags were checked, but your Add-to-Cart & Checkout funnel is unmonitored → Activate Daily Monitoring" — triggers signup and checkout.
Conversion & Viral CTAs:

- "Copy Shareable Audit Link (Active 7 Days)" — drives prospect outreach and Reddit/Slack sharing.
- "Your homepage tags were checked, but your Add-to-Cart & Checkout funnel is unmonitored → Activate Daily Monitoring" — triggers signup and checkout.

### Flow B: Self-Serve Activation & Plain-English Journey Setup (Target: Under 3 Minutes)

- User authenticates via Supabase Auth (Google OAuth or Magic Link) and adds their first domain (pre-populated from their free audit URL).
- User chooses a template (Shopify E-Commerce Funnel, B2B Lead Form, or Custom Journey) and enters plain-English steps (e.g., "Open product URL, click Accept on cookie banner, click Add to Cart, open cart drawer, click Checkout").
- SignalGuard runs a Dry-Run Calibration in headless Chromium: GPT-6.1 Terra translates the plain-English steps into deterministic Playwright selectors, executes the journey, and presents the discovered network events (page_view, view_item, add_to_cart, begin_checkout, Meta AddToCart, InitiateCheckout).
- User toggles which events and required parameters (value, currency, event_id, gcs) to lock as the Expected Baseline Schema, connects Slack/Email, and enables the daily schedule.

### Flow C: Daily Execution, Diffing & AI Remediation

- Scheduler dispatches journeys to Cloudflare Browser Run workers at configured daily intervals (or immediately via deploy webhook).
- Worker runs three clean browser contexts (or configured consent profile), captures network payloads, and compares them deterministically against the locked Baseline Schema.
- Zero-Noise Verification Gate: If a run fails or detects a leak, the worker automatically waits 60 seconds and executes one clean-session confirmation retry before raising an incident.
- AI Triage (Anomalies Only): Only upon confirmed failure does SignalGuard pass the Before vs. After JSON payload diff and DOM snapshot metadata to GPT-6.1 Terra to generate a concise Root-Cause & Fix Ticket, immediately dispatched to Slack and Email.

### Flow D: Agency Prospecting & Branded Client Status Loop

- Agency runs free/unlimited audits on prospective client websites and sends clean signalguard.dev/audit/{slug} URLs in pitch emails.
- Upon closing the client, the agency adds the domain to its $99/mo Agency Workspace and shares a read-only Live Tracking Health Page (signalguard.dev/status/{agency-slug}/{client-slug}) with the client.
- Every status page and Monday morning digest displays a clean footer: "24/7 Conversion & Consent Monitoring by SignalGuard", creating compounding B2B referral loops.

## 6. Functional Requirements & Acceptance Criteria


### FR-1: 3-State Synthetic Consent & Network Auditor (P0)

- FR-1.1 Isolated Context Execution: Every audit executes three fresh, zero-cookie Playwright BrowserContext sessions against the target URL:  State 1 (Pre-Consent): Load page, wait for network idle (capped at 6s), record all outgoing tracking requests and set cookies without clicking any banner.  State 2 (Reject All): Load fresh context, detect CMP banner via maintained Top-25 CMP selector registry (Cookiebot, OneTrust, Usercentrics, CookieYes, Complianz, Didomi, Quantcast, Iubenda, Shopify Privacy, Borlabs, CookieHub, Termly, Axeptio, Pandectes, Klaro, etc.), click the Reject/Deny control, wait 3s, record all outgoing requests and cookies.  State 3 (Accept All): Load fresh context, click the Accept/Allow All control, wait 4s, record all outgoing requests, cookies, and window.dataLayer entries.
FR-1.1 Isolated Context Execution: Every audit executes three fresh, zero-cookie Playwright BrowserContext sessions against the target URL:

- State 1 (Pre-Consent): Load page, wait for network idle (capped at 6s), record all outgoing tracking requests and set cookies without clicking any banner.
- State 2 (Reject All): Load fresh context, detect CMP banner via maintained Top-25 CMP selector registry (Cookiebot, OneTrust, Usercentrics, CookieYes, Complianz, Didomi, Quantcast, Iubenda, Shopify Privacy, Borlabs, CookieHub, Termly, Axeptio, Pandectes, Klaro, etc.), click the Reject/Deny control, wait 3s, record all outgoing requests and cookies.
- State 3 (Accept All): Load fresh context, click the Accept/Allow All control, wait 4s, record all outgoing requests, cookies, and window.dataLayer entries.
- FR-1.2 Tag & Endpoint Parsers: Deterministically intercept and parse query strings and POST bodies for:  GA4: [google-analytics.com/g/collect](https://google-analytics.com/g/collect), region*[.google-analytics.com/g/collect](https://.google-analytics.com/g/collect), and custom first-party /g/collect endpoints (extract tid, en, ep.*, epn.*, gcs, gcd).  Google Ads: [googleadservices.com/pagead/conversion](https://googleadservices.com/pagead/conversion), googleads.g.doubleclick.net (extract conversion ID, label, gcs, gcd, value).  Meta Pixel: [facebook.com/tr](https://facebook.com/tr) (extract id, ev, eid / event_id, cd[value], cd[currency]).  TikTok Pixel: [analytics.tiktok.com/api/v2/pixel](https://analytics.tiktok.com/api/v2/pixel) (extract pixel code, event type, value/currency).
FR-1.2 Tag & Endpoint Parsers: Deterministically intercept and parse query strings and POST bodies for:

- GA4: [google-analytics.com/g/collect](https://google-analytics.com/g/collect), region*[.google-analytics.com/g/collect](https://.google-analytics.com/g/collect), and custom first-party /g/collect endpoints (extract tid, en, ep.*, epn.*, gcs, gcd).
- Google Ads: [googleadservices.com/pagead/conversion](https://googleadservices.com/pagead/conversion), googleads.g.doubleclick.net (extract conversion ID, label, gcs, gcd, value).
- Meta Pixel: [facebook.com/tr](https://facebook.com/tr) (extract id, ev, eid / event_id, cd[value], cd[currency]).
- TikTok Pixel: [analytics.tiktok.com/api/v2/pixel](https://analytics.tiktok.com/api/v2/pixel) (extract pixel code, event type, value/currency).
- FR-1.3 Consent Mode v2 Decoding: Decode gcs (G100, G101, G110, G111) and gcd (11<ad_storage>1<analytics_storage>1<ad_user_data>1<ad_personalization>5) single-character state codes (l unset, p denied default, q denied default+update, r denied-to-granted, t granted default, n granted update without default, u granted-to-denied, v granted default+update).  Flag l across all four slots or t/v prior to interaction as Consent Mode misconfigurations, while clearly noting in UI tooltips that Google does not officially publish gcd encoding specs and decoding is diagnostic.     CookieHub Docs + 1
- Acceptance Criteria:  Single-page 3-state audit completes in under 20 seconds for 90% of standard storefronts.  Pre-consent firing of [facebook.com/tr](https://facebook.com/tr) or GA4 with gcs=G111 prior to user interaction triggers a CRITICAL_PRE_CONSENT_LEAK finding.  If no CMP banner is found within 4 seconds, State 2 and State 3 gracefully resolve as NO_CMP_DETECTED rather than throwing a worker crash.
Acceptance Criteria:

- Single-page 3-state audit completes in under 20 seconds for 90% of standard storefronts.
- Pre-consent firing of [facebook.com/tr](https://facebook.com/tr) or GA4 with gcs=G111 prior to user interaction triggers a CRITICAL_PRE_CONSENT_LEAK finding.
- If no CMP banner is found within 4 seconds, State 2 and State 3 gracefully resolve as NO_CMP_DETECTED rather than throwing a worker crash.

### FR-2: Plain-English Multi-Step Journey Builder & Selector Self-Healing (P0)

- FR-2.1 Setup Compilation: Users enter up to 6 sequential steps in natural language (plus optional target URLs). During initial setup, SignalGuard loads the page, captures a pruned accessibility/DOM tree (interactive elements only), and invokes GPT-6.1 Terra to output deterministic Playwright actions (click, fill, waitForSelector, navigate) with resilient CSS/ARIA locators.
- FR-2.2 Deterministic Daily Replay: Scheduled daily executions run purely via saved Playwright selectors with zero LLM API calls during healthy runs.
- FR-2.3 Automated Self-Healing: If a step throws TimeoutError or ElementNotFound, SignalGuard captures the current pruned DOM tree, calls GPT-6.1 Terra once to locate the updated element selector, retries the step, logs a non-critical SELECTOR_HEALED audit notice, and updates the stored selector if the retry succeeds.
- Acceptance Criteria:  Healthy scheduled journeys consume $0.00 in LLM tokens.  If a Shopify button class changes (e.g., .btn-atc-v1 to .btn-atc-v2), the self-healer recovers the journey without firing a false-positive tracking alert.  Out-of-stock product buttons trigger a distinct JOURNEY_BLOCKED_OOS warning rather than a TRACKING_DOWN incident.
Acceptance Criteria:

- Healthy scheduled journeys consume $0.00 in LLM tokens.
- If a Shopify button class changes (e.g., .btn-atc-v1 to .btn-atc-v2), the self-healer recovers the journey without firing a false-positive tracking alert.
- Out-of-stock product buttons trigger a distinct JOURNEY_BLOCKED_OOS warning rather than a TRACKING_DOWN incident.

### FR-3: Baseline Schema Diffing & False-Positive Suppression (P0)

- FR-3.1 Schema Assertions: For each journey step, users assert:  Required tags/events that MUST fire (e.g., Meta: AddToCart, GA4: add_to_cart).  Required non-null parameters (e.g., value is numeric and greater than 0, currency matches 3-letter ISO code, event_id present).  Forbidden tags in Pre-Consent / Reject All states.  Duplicate-fire guard (exact event + tag ID fired more than once per step).
FR-3.1 Schema Assertions: For each journey step, users assert:

- Required tags/events that MUST fire (e.g., Meta: AddToCart, GA4: add_to_cart).
- Required non-null parameters (e.g., value is numeric and greater than 0, currency matches 3-letter ISO code, event_id present).
- Forbidden tags in Pre-Consent / Reject All states.
- Duplicate-fire guard (exact event + tag ID fired more than once per step).
- FR-3.2 Confirmation Retry & Custom Headers: Every failed run automatically triggers 1 fresh-session retry 60 seconds later before transitioning status to INCIDENT_OPEN. Paid workspaces can configure a custom User-Agent token or custom HTTP header (X-SignalGuard-Monitor: <secret>) so customer teams can whitelist synthetic checks inside Cloudflare WAF / Bot Fight Mode.
- Acceptance Criteria:  Transient network timeouts that recover on the 60-second retry never dispatch Slack/Email alerts.  WAF challenge pages (HTTP 403/429 or Cloudflare Turnstile DOM signatures) are explicitly categorized as WAF_BLOCKED with one-click whitelisting instructions instead of false tracking alerts.
Acceptance Criteria:

- Transient network timeouts that recover on the 60-second retry never dispatch Slack/Email alerts.
- WAF challenge pages (HTTP 403/429 or Cloudflare Turnstile DOM signatures) are explicitly categorized as WAF_BLOCKED with one-click whitelisting instructions instead of false tracking alerts.

### FR-4: AI Root-Cause Triage & Developer Fix Tickets (P0)

- FR-4.1 Anomaly Synthesis: On confirmed incidents, pass the last-known-good payload, current failed payload, consent transitions, console error excerpt, and CMP state to GPT-6.1 Terra with strict JSON-schema output.
- FR-4.2 Structured Ticket Output: Every incident displays:  Executive Impact (1 sentence): Plain-English business impact (e.g., "Meta Advantage+ is no longer receiving AddToCart value parameters after users accept Cookiebot.").  Technical Root Cause: Pinpointed network/consent/trigger failure.  Copy-Paste Remediation Steps: Actionable GTM trigger order, gtag('consent', 'update'), or Shopify Customer Events pixel fix steps.  One-Click Copy Markdown for pasting directly into Jira, Linear, ClickUp, or Slack.
FR-4.2 Structured Ticket Output: Every incident displays:

- Executive Impact (1 sentence): Plain-English business impact (e.g., "Meta Advantage+ is no longer receiving AddToCart value parameters after users accept Cookiebot.").
- Technical Root Cause: Pinpointed network/consent/trigger failure.
- Copy-Paste Remediation Steps: Actionable GTM trigger order, gtag('consent', 'update'), or Shopify Customer Events pixel fix steps.
- One-Click Copy Markdown for pasting directly into Jira, Linear, ClickUp, or Slack.
- Acceptance Criteria:  AI triage completes within 8 seconds of incident confirmation and validates strictly against the Zod response schema.  Zero speculative claims: prompts strictly ground explanations in captured network requests and dataLayer dumps.
Acceptance Criteria:

- AI triage completes within 8 seconds of incident confirmation and validates strictly against the Zod response schema.
- Zero speculative claims: prompts strictly ground explanations in captured network requests and dataLayer dumps.

### FR-5: Alerting, Monday Health Digests & Deploy Webhooks (P0 / P1)

- FR-5.1 Instant Alerts (P0): Dispatch Slack Webhook (Block Kit formatted with severity badge, domain, step, root cause, and deep link) and Resend Email alerts within 2 minutes of confirmed failure, plus a RESOLVED notification once a subsequent run passes.
- FR-5.2 Monday Morning Digest (P0): Every Monday at 08:00 workspace local time, send a concise summary email/Slack message detailing total runs executed, domains verified healthy, active leaks, and incidents resolved over the past 7 days.
- FR-5.3 Deploy Trigger Webhook (P1 — Agency/Scale): Expose an authenticated POST endpoint (POST /api/v1/webhooks/trigger/{domain_id}) allowing CI/CD pipelines (GitHub Actions, Vercel, Shopify theme deploy hooks) to trigger immediate post-deploy verification runs.
- Acceptance Criteria:  Duplicate alerts for an already-open identical incident are suppressed (debounced) until status changes or 24 hours elapse.
Acceptance Criteria:

- Duplicate alerts for an already-open identical incident are suppressed (debounced) until status changes or 24 hours elapse.

### FR-6: Shareable Audit Links & Agency Branded Status Pages (P0)

- FR-6.1 Free Prospect Audit Links: Every homepage audit generates a clean read-only URL (signalguard.dev/audit/{nanoid}) cached in Supabase/R2 that expires after 7 days (unless claimed into a paid workspace).
- FR-6.2 Agency Status Portals: Agency ($99) and Scale ($199) accounts can toggle public or passcode-protected read-only status pages per client domain displaying 30-day uptime bars, last verified timestamp, and agency logo alongside the subtle SignalGuard footer badge.
- Acceptance Criteria:  Public audit links render via static/ISR edge caching in under 500ms with zero database bottlenecks during traffic spikes.
Acceptance Criteria:

- Public audit links render via static/ISR edge caching in under 500ms with zero database bottlenecks during traffic spikes.

### FR-7: Auth, Multi-Tenancy & Paddle Billing (P0)

- FR-7.1 Workspace Isolation: Strict Supabase Row-Level Security (RLS) isolating all domains, journeys, runs, and credentials by workspace_id.
- FR-7.2 Merchant of Record Billing: Integrate Paddle Billing (overlay checkout + customer portal + verified webhooks for subscription.created, subscription.updated, subscription.canceled, subscription.past_due) to handle global VAT/sales tax compliance automatically.
- FR-7.3 Tier Metering: Enforce domain limits, daily journey quotas, history retention windows, and webhook access cleanly at the API layer with non-destructive soft locks (users can always view historical data if downgraded).

## 7. Non-Functional Requirements (NFRs)


| Category | Requirement | Target / Guardrail |
| --- | --- | --- |
| Performance | Homepage 3-state audit latency | Median under 15s; P95 under 25s. |
| Performance | Dashboard & Public Audit Page TTFB | Under 500ms globally via Vercel Edge / CDN caching. |
| Scalability & Compute Limits | Cloudflare Browser Run concurrency & session hygiene | Workers Paid plan supports up to 200 concurrent browser sessions and 3 new instances/sec. Enqueue scheduled runs via staggered cron batches; strictly call browser.close() inside finally blocks to eliminate idle-timeout billing leaks. |
| Reliability | Worker failure resilience | Dead-letter queue for crashed browser instances; automated health alerting if worker error rate exceeds 5% over 15 minutes. |
| Security & Privacy | Zero PII storage | Strip query parameters matching email/phone/PII patterns (em, ph, email) before storing network logs. Never accept or store live payment credentials. |
| Abuse Prevention | Free scanner rate limiting | Turnstile CAPTCHA on homepage scanner + IP rate limit (5 free audits/hour per IP) + SSRF blocklist rejecting private RFC1918/localhost IPs and non-HTTP(S) schemes. |
| Data Retention | Storage lifecycle | Free audits expire after 7 days; Site tier retains 90 days of run payloads; Agency/Scale retains 180 days; raw screenshots stored in Cloudflare R2 (zero egress fees). |


## 8. System Architecture & Data Model Overview


### Lean v1.0 Technology Stack


| Layer | Technology Choice | Rationale |
| --- | --- | --- |
| Frontend & API | Next.js (App Router) + TypeScript + Tailwind CSS on Vercel | Fast solo shipping, edge-cached public audit pages, unified API routes. |
| Database & Auth | Supabase (PostgreSQL + Auth + RLS + pg_cron) | Unified relational store, row-level tenant isolation, and scheduling. |
| Headless Browser Engine | Cloudflare Browser Run (Playwright API on Workers Paid) | $0.09/browser-hour economics, 200 concurrent browser ceiling, zero Chromium container ops. |
| Artifact Storage | Cloudflare R2 | Zero-egress storage for step screenshots and full JSON payload archives. |
| AI Reasoning Engine | GPT-6.1 Terra ($1.00 input / $5.00 output per 1M tokens) | Used selectively on journey setup, selector self-healing, and confirmed anomalies only. |
| Billing (MoR) | Paddle Billing | Handles global taxes/VAT across 300+ markets at 5% + $0.50 flat. |
| Email & Product Analytics | Resend (Transactional/Digests) + PostHog (Funnel/Retention) | Clean developer ergonomics and instant PLG funnel visibility. |


### Core Relational Schema Blueprint (Supabase PostgreSQL)

```
-- Core Workspace & Billing State
workspaces (
  id uuid primary key,
  name text not null,
  plan_tier text not null default 'free', -- free | site | agency | scale
  paddle_customer_id text,
  paddle_subscription_id text,
  slack_webhook_url text,
  digest_day_hour text default 'MON_08',
  brand_logo_url text,
  created_at timestamptz default now()
)

-- Monitored Domains
domains (
  id uuid primary key,
  workspace_id uuid references workspaces(id) on delete cascade,
  hostname text not null,
  custom_user_agent text,
  custom_header_key text,
  custom_header_val text,
  public_status_enabled boolean default false,
  public_status_slug text unique,
  last_health_score int,
  created_at timestamptz default now()
)

-- Multi-Step Journeys & Baseline Assertions
journeys (
  id uuid primary key,
  domain_id uuid references domains(id) on delete cascade,
  name text not null,
  start_url text not null,
  steps_json jsonb not null, -- [{ order, natural_desc, selector, action, value }]
  baseline_assertions jsonb not null, -- [{ step_order, consent_state, vendor, event_name, required_params, forbidden }]
  schedule_cron text default '0 6 * * *',
  is_active boolean default true,
  created_at timestamptz default now()
)

-- Execution Runs (Both Paid Journeys & Free Homepage Audits)
audit_runs (
  id uuid primary key,
  workspace_id uuid references workspaces(id) on delete set null,
  journey_id uuid references journeys(id) on delete set null,
  public_slug text unique, -- for 7-day shareable free links
  target_url text not null,
  run_type text not null, -- free_audit | scheduled_journey | webhook_deploy | manual
  status text not null, -- passed | warning | failed | waf_blocked | error
  health_score int,
  cmp_detected text,
  consent_results jsonb not null, -- pre_consent, reject_all, accept_all summaries + gcs/gcd decoded
  r2_artifact_key text, -- full network trace + screenshots in R2
  duration_ms int,
  expires_at timestamptz, -- +7 days for free_audit
  created_at timestamptz default now()
)

-- Confirmed Incidents & AI Remediation Tickets
incidents (
  id uuid primary key,
  workspace_id uuid references workspaces(id) on delete cascade,
  domain_id uuid references domains(id) on delete cascade,
  journey_id uuid references journeys(id) on delete cascade,
  first_run_id uuid references audit_runs(id),
  latest_run_id uuid references audit_runs(id),
  severity text not null, -- critical | warning
  category text not null, -- pre_consent_leak | missing_event | param_drop | duplicate_fire | consent_mode_error
  status text not null default 'open', -- open | resolved | muted
  ai_summary text,
  ai_root_cause text,
  ai_fix_markdown text,
  notified_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz default now()
)
```


## 9. UX & Design Principles

SignalGuard's visual identity should communicate clinical diagnostic precision—minimalist, crisp, high-contrast, and completely stripped of enterprise dashboard clutter:

- 3-Second Diagnostic Clarity: Every audit report opens with a bold Health Score ring, a 3-column Consent Matrix (Pre-Consent | Reject All | Accept All), and high-contrast traffic-light pills (LEAK, MISSING, HEALTHY). Raw JSON payloads stay collapsed behind expandable technical drawers.
- Evidence First, Explanation Second: Never show a vague "Error detected" message. Pair every red finding directly beside the captured network endpoint, decoded gcs/gcd string, and copy-paste fix block.
- Calm Default State: When everything passes, the dashboard looks deliberately quiet and reassuring—reinforcing the emotional payoff of "ad-spend insurance" without unnecessary charts or vanity widgets.
- Zero-Friction Handoff: Every AI fix ticket includes a one-click "Copy Developer Ticket" button formatted cleanly for Slack, Linear, or Jira so non-technical PPC managers can hand bugs to developers without translating DevTools jargon.

## 10. Pricing, Packaging & Unit Economics


| Feature | Free ($0) | Site ($39/mo · $390/yr) | Agency ($99/mo · $990/yr) | Scale ($199/mo · $1,990/yr) |
| --- | --- | --- | --- | --- |
| On-Demand 3-State Audits | 5 / hr (Single Page) | Unlimited | Unlimited | Unlimited |
| Monitored Domains | — | 1 Domain | 10 Domains | 30 Domains |
| Scheduled Daily Journeys | — | 3 Journeys / day | 30 Journeys / day | 100 Journeys / day |
| Consent Mode v2 & Pre-Consent Checks | Included | Included | Included | Included |
| Plain-English AI Self-Healing | — | Included | Included | Included |
| AI Root-Cause Fix Tickets | Preview (1 issue) | Unlimited | Unlimited | Unlimited |
| Slack Alerts & Monday Digest | — | Included | Included | Included |
| Deploy Webhook Triggers | — | — | Included | Included |
| Shareable Audit Links | 7-day expiry | Permanent | Permanent | Permanent |
| Branded Client Status Pages | — | — | Included | Included |
| Proxy Exit Regions | Default US/EU | Default US/EU | US + EU | US + EU + UK |
| History Retention | 7 Days | 90 Days | 180 Days | 180 Days |
| Modeled Monthly COGS | ~$0.002 / audit | $3.95 | $11.13 | $24.85 |
| Modeled Gross Margin | PLG Acquisition | 89.9% | 88.8% | 87.5% |

Primary Conversion Triggers (Free-to-Paid Friction Points):

- Leak Remediation Gate: Free scan reveals full leak count and red badges, displays the first AI fix snippet completely, and prompts upgrade to unlock ongoing daily monitoring and automated regression alerts.
- Funnel Depth Gap: Free scan audits landing pages only; clicking "Test Add-to-Cart & Checkout Funnel" requires the $39/mo Site plan.
- Agency Portfolio Trigger: Adding Domain #2 or enabling Branded Client Status Pages triggers the $99/mo Agency upgrade.

## 11. Success Metrics & PostHog Instrumentation

North Star Metric: Weekly Verified Journeys Completed across active paid domains (measures continuous delivered value and directly predicts low churn).


| Funnel Stage | Key Metric | 90-Day Target | PostHog Event Name |
| --- | --- | --- | --- |
| Acquisition (PLG) | Unauthenticated Homepage Audits / Week | 350+ / week | public_audit_started, public_audit_completed |
| Viral Loop | Shareable Audit Link Copy & External View Rate | Greater than 20% of audits shared; 1.8+ views/link | audit_link_copied, shared_audit_viewed |
| Activation | Free Audit → Workspace Signup → First Journey Live | At least 12% signup; 60% live within 24h | workspace_created, journey_baseline_locked |
| Monetization | Free Workspace → Paid Subscription Conversion | At least 18% within 14 days | paddle_checkout_completed |
| Value Delivery | Real Incidents Caught & Developer Tickets Copied | Greater than 65% copy rate on open incidents | incident_confirmed, fix_ticket_copied |
| Retention | Month-3 Logo Retention (Agency Tier) | Greater than 88% | monday_digest_opened, subscription_renewed |
| System Health | False-Positive / WAF-Block Incident Rate | Under 3% of total runs | run_waf_blocked, incident_marked_false_positive |


## 12. 4-Week MVP Delivery Roadmap & Validation Gate


### Gate 0: 48-Hour Pre-Build Validation (Before Writing Production App Code)

- Deliverable: A 150-line standalone Playwright script executing 3-state (Pre-Consent, Reject All, Accept All) network capture and outputting a clean single-page HTML report.
- Distribution: Post live free-audit offers in r/PPC, r/GoogleTagManager, and r/GoogleAnalytics.
- Go / No-Go Threshold: Complete 25 real store audits; confirm measurable pre-consent leaks or Consent Mode issues on at least 40% of tested sites, and secure at least 3 agency pre-commitments ($99/mo) or 5 store pre-commitments ($39/mo).

### 4-Week Production MVP Sprint Plan


| Sprint | Focus Area | Concrete Deliverables & Exit Criteria |
| --- | --- | --- |
| Week 1 | Core Browser Engine & 3-State Auditor | Deploy Cloudflare Browser Run Playwright Worker with strict session cleanup, SSRF guardrails, Top-25 CMP selector registry, GA4/Meta/Google Ads/TikTok network parsers, and gcs/gcd Consent Mode v2 decoder. Exit: End-to-end 3-state JSON output in under 20s across 20 real e-commerce URLs. |
| Week 2 | PLG Homepage Scanner, Auth & Billing | Ship Next.js frontend with zero-signup homepage scanner, progressive loading UI, 7-day shareable /audit/{slug} pages, Supabase Auth + RLS schema, Paddle Billing checkout/webhooks, and PostHog instrumentation. Exit: Public audit live and shareable; test subscription upgrades/downgrades working end-to-end. |
| Week 3 | Plain-English Journeys, Diffing & AI Triage | Build Dry-Run Journey Calibration (plain-English → Playwright selectors), Baseline Schema locking UI, scheduled cron runner, 60s confirmation retry, AI selector self-healing, and GPT-6.1 Terra structured Root-Cause Fix Ticket generator. Exit: 3-step Shopify checkout journey runs daily with $0 LLM spend when healthy and accurate AI fix ticket on intentional tag break. |
| Week 4 | Alerts, Agency Status Pages & Programmatic SEO | Ship Slack Block Kit alerts, Resend instant alerts + Monday Morning Digest, Deploy Trigger Webhook API, Agency Branded Client Status Pages, custom WAF header settings, and 4 high-intent SEO utility pages (GA4 Consent Mode v2 Checker, Meta Pixel Leak Scanner, Shopify Tag Health Test, Cookiebot Breakage Auditor). Exit: Full production launch and onboarding of Gate 0 pilot agencies. |


## 13. Risk Register & Mitigations


| Risk | Severity | Likelihood | Mitigation Strategy |
| --- | --- | --- | --- |
| WAF / Cloudflare Turnstile Blocking Headless Browsers | High | High | Support custom customer-whitelisted User-Agent and X-SignalGuard-Monitor headers on paid domains; detect WAF challenge pages explicitly as WAF_BLOCKED rather than false tracking failures; scope free scans to public landing pages with lower bot friction. |
| False-Positive Alert Fatigue Driving Churn | High | Medium | Enforce mandatory 60-second clean-session retry before firing alerts; separate out-of-stock DOM blocks (JOURNEY_BLOCKED_OOS) from tag failures; run AI selector self-healing automatically before declaring an incident. |
| CMP Selector Drift Breaking Reject/Accept Clicks | Medium | Medium | Maintain versioned JSON selector definitions for the top 25 CMPs with fallback semantic ARIA/text matching (button matching localized Accept/Reject patterns) and weekly automated canary tests against reference CMP demo pages. |
| Undocumented Google gcd Parameter Format Shifts | Medium | Low | Decouple gcd parsing into an isolated versioned parser module, cross-validate against gcs and actual cookie/ping presence, and display clear diagnostic disclaimers in the UI. |
| Cloudflare Browser Run Concurrency / Idle Cost Spikes | Medium | Low | Enforce strict finally { await browser.close() } cleanup, 30s hard timeout per free scan, Turnstile + IP rate limiting on homepage audits, and staggered cron queues across the 24-hour window. |
