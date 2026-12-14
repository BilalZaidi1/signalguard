# Functional Specification Document (FSD): SignalGuard (v1.0 MVP)


| Document Attribute | Specification |
| --- | --- |
| Document ID | SG-FSD-001 |
| Version | 1.0 (Baseline for Engineering & QA Handoff) |
| Parent Document | SignalGuard PRD v1.0 (signalguard.dev) |
| Author | Chief Business Analyst |
| Target Audience | Frontend/Backend Engineering, QA Automation, DevOps, Product Design |
| Technology Baseline | Next.js (App Router), TypeScript, Tailwind CSS, Supabase (PostgreSQL + Auth + RLS + pg_cron), Cloudflare Browser Run & R2, GPT-6.1 Terra, Paddle Billing, Resend, PostHog |


## 1. Purpose, Scope & Terminology

This Functional Specification Document (FSD) translates the SignalGuard v1.0 PRD into deterministic system behaviors, business rules, state transitions, data contracts, validation criteria, and exception-handling logic. Engineering teams should implement directly against these specifications; QA teams should derive test suites directly from the acceptance rules and edge-case matrices defined below.


### Standard Definitions & Acronyms


| Term | Functional Definition |
| --- | --- |
| 3-State Audit | Three sequential, isolated headless browser contexts executed against one URL: PRE_CONSENT, REJECT_ALL, and ACCEPT_ALL. |
| CMP | Consent Management Platform (e.g., Cookiebot, OneTrust, Usercentrics, Complianz, Shopify Privacy). |
| Journey | A saved sequence of 1 to 6 deterministic browser actions (navigation, clicks, form fills) ending in conversion telemetry verification. |
| Baseline Schema | User-approved assertions defining required events, required non-null parameters, forbidden pre-consent tags, and duplicate-fire thresholds per journey step. |
| Incident | A confirmed regression or privacy leak verified across an initial failed run plus a mandatory 60-second clean-session retry. |
| Self-Healing | Automated single-pass LLM recovery triggered exclusively when a saved DOM selector fails to resolve during scheduled execution. |


## 2. Actors, Roles & Plan Entitlements Matrix


### 2.1 System Actors


| Actor ID | Actor Name | Authentication Mode | Primary Capabilities |
| --- | --- | --- | --- |
| ACT-01 | Anonymous Visitor | Unauthenticated (Cloudflare Turnstile + IP rate limit) | Execute 3-state single-page audits, view/copy 7-day shareable audit links, preview 1 AI fix snippet. |
| ACT-02 | Workspace Owner | Supabase Auth (Google OAuth / Magic Link) | Manage Paddle billing, workspace settings, Slack/Email integrations, brand logo, domains, journeys, and team members. |
| ACT-03 | Workspace Member (Agency/Scale) | Supabase Auth (Invited to workspace_id) | Add/edit domains and journeys, acknowledge/mute incidents, copy fix tickets, manage public status pages. Cannot alter billing. |
| ACT-04 | Public Status Viewer | Unauthenticated (Optional 6-digit workspace passcode) | Read-only view of an Agency's branded client health status page and 30-day uptime bars. |
| ACT-05 | Scheduled Cron Worker | Internal Service Role / Signed Worker Token | Dispatch daily scheduled journeys, Monday morning digests, and TTL cleanup jobs. |
| ACT-06 | CI/CD Deploy System | Domain-Scoped Bearer Token (sg_wh_...) | Trigger immediate out-of-band journey verification runs post-deployment. |


### 2.2 Tier Entitlement & Hard Metering Rules

All quota checks execute server-side before allocating Cloudflare Browser Run compute or persisting new records.


| Capability / Limit | free ($0) | site ($39/mo) | agency ($99/mo) | scale ($199/mo) | Enforcement Behavior on Limit Breach |
| --- | --- | --- | --- | --- | --- |
| Single-Page 3-State Audits | 5 / hr / IP | Unlimited | Unlimited | Unlimited | HTTP 429 with countdown timer and upgrade CTA. |
| Active Monitored Domains | 0 | 1 | 10 | 30 | Block POST /api/v1/domains with HTTP 403 (PLAN_DOMAIN_LIMIT_REACHED). |
| Scheduled Daily Journeys (Total) | 0 | 3 | 30 | 100 | Block is_active = true toggle with HTTP 403 (PLAN_JOURNEY_LIMIT_REACHED). |
| Max Steps per Journey | — | 6 | 6 | 6 | Validation error HTTP 422 (MAX_STEPS_EXCEEDED). |
| AI Fix Tickets | Preview (Top 1 issue) | Unlimited | Unlimited | Unlimited | Free view blurs issues #2+ behind upgrade modal. |
| Shareable Audit Link TTL | 7 Days | Permanent | Permanent | Permanent | Nightly cron purges expired free rows and R2 artifacts. |
| Deploy Trigger Webhook | Disabled | Disabled | Enabled | Enabled | HTTP 403 (FEATURE_REQUIRES_AGENCY_TIER). |
| Branded Client Status Pages | Disabled | Disabled | Enabled | Enabled | Toggle disabled in UI; API rejects public_status_enabled = true. |
| Proxy Exit Regions | Default US/EU | Default US/EU | US, EU | US, EU, UK | Region selector locked by tier. |
| Payload & Run Retention | 7 Days | 90 Days | 180 Days | 180 Days | Daily purge job deletes runs older than tier window. |


## 3. Detailed Functional Specifications


### FS-01: Unauthenticated 3-State Live Audit Engine (Maps to PRD FR-1)


#### FS-01.1 Input Validation & SSRF Security Gate

Before spawning any browser context, the backend MUST validate the submitted target_url:

- Normalization: Trim whitespace; prepend https:// if no scheme is provided; reject any scheme other than http: or https:.
- Length & Syntax: Reject URLs longer than 2,048 characters or failing standard WHATWG URL parsing (ERR_INVALID_URL).
- SSRF Protection: Resolve hostname DNS prior to browser navigation. Reject raw IP literals and any resolved A/AAAA record falling within loopback (127.0.0.0/8, ::1), RFC1918 private networks (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16), link-local / cloud metadata (169.254.0.0/16, fe80::/10), or reserved ranges (0.0.0.0/8). Return HTTP 400 (ERR_BLOCKED_TARGET_HOST).
- Abuse Controls (Anonymous Only): Require a valid Cloudflare Turnstile token and enforce an IP sliding window of 5 audits per 60 minutes (stored in Upstash/Supabase rate-limit table).

#### FS-01.2 Progressive Execution Pipeline

The frontend connects via Server-Sent Events (SSE) (GET /api/v1/audits/{id}/stream) to receive real-time phase updates while the Cloudflare Browser Run Worker executes three strictly isolated Playwright BrowserContext instances (fresh cookies, empty localStorage/sessionStorage, standard desktop viewport 1440x900).


| Phase | Context Action | Wait & Timeout Rules | Captured Artifacts |
| --- | --- | --- | --- |
| 1. PRE_CONSENT | Navigate to target_url with waitUntil: 'domcontentloaded'. Do NOT click any element. | Wait up to 6,000ms for network quiet (networkidle capped at 6s). | Outgoing matched tracking requests, document.cookie, window.dataLayer snapshot, CMP banner detection match. |
| 2. REJECT_ALL | Open fresh context, navigate to target_url. Execute CMP Detector (FS-01.3). Click matched Reject/Deny control. | Wait 3,500ms post-click for network hits and cookie mutation. | Outgoing matched requests (pre- and post-click tagged separately), post-reject cookies, dataLayer diff. |
| 3. ACCEPT_ALL | Open fresh context, navigate to target_url. Execute CMP Detector. Click matched Accept/Allow All control. | Wait 4,500ms post-click for deferred tags and consent updates. | Outgoing matched requests, post-accept cookies, dataLayer snapshot, 1 viewport WebP screenshot (stored in R2). |

Hard Execution Ceiling: Total worker execution time MUST terminate at 30,000ms with browser.close() strictly enclosed inside a finally block.


#### FS-01.3 Top-25 CMP Detection & Fallback Cascade

The worker evaluates CMP presence using a two-tier cascade (maximum lookup window: 4,000ms):

- Tier 1 — Registry Match: Iterate over a versioned JSON registry (cmp-registry.v1.json) containing known container, Accept, and Reject CSS/iframe selectors for the Top 25 CMPs (Cookiebot, OneTrust, Usercentrics, CookieYes, Complianz, Didomi, Quantcast Choice, Iubenda, Shopify Customer Privacy, Borlabs Cookie, CookieHub, Termly, Axeptio, Pandectes, Klaro, Osano, TrustArc, Ketch, Sourcepoint, CookieFirst, CookieScript, Clym, Enzuzo, Consentmo, Real Cookie Banner). Registry entries MUST explicitly specify whether controls reside inside an iframe or open Shadow DOM (pierce).
- Tier 2 — Semantic Heuristic Fallback: If Tier 1 returns no visible banner, scan visible top-level modal/dialog/banner roles ([role="dialog"], [aria-label*="cookie" i], [id*="consent" i]) for clickable buttons matching localized Accept patterns (accept all, allow all, agree, alle akzeptieren, tout accepter, aceptar todo) and Reject patterns (reject all, decline, deny, only necessary, alle ablehnen, tout refuser).
- Graceful Miss: If neither tier locates a banner within 4,000ms, record cmp_detected = null, mark States 2 and 3 as NO_CMP_DETECTED, and do NOT throw a runtime failure.

#### FS-01.4 Deterministic Health Score Formula (0–100)

Every completed audit computes an unambiguous health_score starting from 100 using deterministic deductions:


| Finding Code | Condition | Severity | Point Deduction | Cap per Audit |
| --- | --- | --- | --- | --- |
| CRITICAL_PRE_CONSENT_LEAK | Meta Pixel, TikTok Pixel, or Google Ads fires in PRE_CONSENT; OR GA4 fires in PRE_CONSENT with granted storage (gcs=G111 or G110 or G101). | critical | -35 per offending vendor | -70 |
| CRITICAL_REJECT_LEAK | Any ad pixel or granted GA4 hit fires in REJECT_ALL after clicking Reject. | critical | -30 per offending vendor | -60 |
| CONSENT_MODE_V2_MISCONFIG | CMP detected, Google tags present, and gcd shows all 4 consent signals unset (l) OR gcs/gcd fails to transition to granted in ACCEPT_ALL. | critical | -20 | -20 |
| DUPLICATE_BASE_TAG | Identical vendor + tag_id + event_name fires more than once within the same page-load state (ACCEPT_ALL). | warning | -15 per duplicated tag | -30 |
| MISSING_META_EVENT_ID | Meta Pixel fires conversion/standard events (ViewContent, AddToCart, InitiateCheckout, Purchase) without eid/event_id. | warning | -10 | -10 |
| NO_CMP_DETECTED_WITH_AD_TAGS | Zero CMP detected while active ad pixels fire immediately on load. | warning | -10 | -10 |

- Floor: health_score = Math.max(0, 100 - total_deductions).
- Status Banding: 90–100 → passed (Healthy); 60–89 → warning (Needs Attention); 0–59 → failed (Critical Risk).

### FS-02: Network Telemetry Interception & Consent Mode v2 Decoder (Maps to PRD FR-1.2, FR-1.3)


#### FS-02.1 Vendor Endpoint Interception Rules

Playwright attaches a page.on('request') listener prior to page.goto() and inspects URL query strings and POST request bodies (application/x-www-form-urlencoded, text/plain, application/json).


| Vendor | URL Match Pattern | Extracted Normalized Fields |
| --- | --- | --- |
| GA4 | /(region\d+\.)?google-analytics\.com\/g\/collect/i OR first-party /g/collect containing v=2 and tid=G- | tag_id (tid), event_name (en), gcs, gcd, value (epn.value), currency (ep.currency), transaction_id (ep.transaction_id), client_id (cid). (Note: Split newline-delimited batched POST payloads into individual event records.) |
| Google Ads | /googleadservices\.com\/pagead\/conversion/i OR /googleads\.g\.doubleclick\.net\/pagead\/viewthroughconversion/i | tag_id (path conversion ID AW-...), label, gcs, gcd, value, currency, oid (transaction ID). |
| Meta Pixel | /facebook\.com\/tr\/?/i | tag_id (id), event_name (ev), event_id (eid), value (cd[value]), currency (cd[currency]), consent_status (cs). |
| TikTok Pixel | /analytics\.tiktok\.com\/api\/v2\/pixel/i | tag_id (JSON context.pixel.code), event_name (JSON event), event_id (event_id), value (properties.value), currency (properties.currency). |
| DataLayer | Evaluated via page.evaluate(() => window.dataLayer) at state end | Serialized array of pushed event names (event), ecommerce.value, ecommerce.currency, and consent command entries (default / update). |


#### FS-02.2 Google Consent Mode v2 Decoding Truth Tables

1. gcs Parameter (Basic Consent State):


| gcs Code | ad_storage | analytics_storage | Functional Interpretation |
| --- | --- | --- | --- |
| G100 | Denied | Denied | Both advertising and analytics storage blocked. Safe in PRE_CONSENT / REJECT_ALL. |
| G101 | Denied | Granted | Analytics allowed; ads blocked. Flag if user clicked Reject All. |
| G110 | Granted | Denied | Ads allowed; analytics blocked. Flag as leak in PRE_CONSENT / REJECT_ALL. |
| G111 | Granted | Granted | Full storage granted. Expected in ACCEPT_ALL; critical leak in PRE_CONSENT / REJECT_ALL. |

2. gcd Parameter (Consent Mode v2 Granular State):
Parse regex /^11([a-z])\d([a-z])\d([a-z])\d([a-z])\d/i extracting four ordered capture groups: [1] ad_storage, [2] analytics_storage, [3] ad_user_data, [4] ad_personalization.


| Character | Default State | Update State | Diagnostic Evaluation |
| --- | --- | --- | --- |
| l | Not Set | Not Set | Consent Mode v2 missing/unconfigured for this signal. |
| p | Denied | Not Updated | Compliant default pre-consent state. |
| q | Denied | Denied | Compliant post-Reject state. |
| r | Denied | Granted | Compliant post-Accept transition. |
| t | Granted | Not Updated | Default granted before interaction (GDPR violation in EU). |
| u | Granted | Denied | Default granted prior to Reject click (Pre-consent leak risk). |
| v | Granted | Granted | Always granted (Pre-consent leak). |
| n | Not Set | Granted | Granted update without default declaration (race-condition risk). |

UI Business Rule: Any UI component rendering decoded gcd values MUST display an info tooltip stating: "Decoded from Google's diagnostic gcd network parameter; verified alongside gcs and observed cookie behavior."


#### FS-02.3 Mandatory PII Redaction Filter (Zero-PII Guarantee)

Before persisting any network payload to PostgreSQL (audit_runs.consent_results) or Cloudflare R2, the worker MUST execute a synchronous recursive redaction pass:

- Key Blocklist: Replace values for keys matching /^(em|ph|fn|ln|ct|st|zp|db|ge|email|phone|user_email|ud\[.*\]|user_data\..*|sha256_.*|external_id)$/i with "[REDACTED_PII]".
- Value Pattern Scrub: Mask any string matching standard email regex (/@/) or 10+ digit phone strings inside query parameters with "[REDACTED_PII]".
- Strict Prohibition: The UI MUST display a warning banner inside the Journey Builder prohibiting entry of live credit-card numbers or real customer passwords.

### FS-03: Plain-English Journey Calibration & AI Self-Healing (Maps to PRD FR-2)


#### FS-03.1 Journey Setup & Dry-Run Compilation

- User supplies start_url and 1 to 6 natural-language step instructions (e.g., Step 1: "Click Accept on the cookie banner", Step 2: "Select size Medium", Step 3: "Click Add to Cart").
- During Dry-Run Calibration, the worker navigates to start_url, extracts a pruned interactive DOM snapshot (retaining only visible a, button, input, select, textarea, [role="button"], [role="link"] elements with id, name, aria-label, data-testid, placeholder, inner text truncated to 80 chars, and unique CSS path; hard-capped at 12,000 characters).
- The backend sends the current step instruction and pruned DOM to GPT-6.1 Terra with response_format: json_schema requiring:  JSON {   "action": "click | fill | select | wait | navigate",   "primary_selector": "string",   "fallback_selector": "string",   "input_value": "string | null",   "confidence": "high | medium | low" }
The backend sends the current step instruction and pruned DOM to GPT-6.1 Terra with response_format: json_schema requiring:

```
{
  "action": "click | fill | select | wait | navigate",
  "primary_selector": "string",
  "fallback_selector": "string",
  "input_value": "string | null",
  "confidence": "high | medium | low"
}
```

- The worker executes the compiled Playwright action, captures network hits for 3,500ms, takes a step confirmation screenshot, and repeats sequentially for subsequent steps.
- Upon calibration completion, the UI presents all discovered vendor events per step so the user can check boxes to lock the Baseline Schema (journeys.baseline_assertions).

#### FS-03.2 Deterministic Scheduled Execution & Self-Healing Rules

- Happy Path ($0.00 LLM Cost): Scheduled daily runs execute exclusively using stored primary_selector (with automatic fallback_selector retry after 3,000ms). Zero LLM API calls occur when selectors resolve.
- Out-of-Stock Pre-Check: If a target Add-to-Cart button is found with disabled attribute or inner text matching /out of stock|sold out|unavailable|notify me/i, halt the journey immediately and record run status blocked_oos (do NOT invoke self-healing and do NOT open a TRACKING_DOWN incident).
- Single-Pass AI Self-Healing: If both primary_selector and fallback_selector throw TimeoutError (6,000ms per selector) and the page is NOT blocked by WAF or OOS:  Capture fresh pruned DOM snapshot (max 12,000 chars).  Invoke GPT-6.1 Terra once with the original natural_desc, failed selectors, and fresh DOM.  If healed selector executes successfully, persist the updated primary_selector to journeys.steps_json, append a non-critical SELECTOR_HEALED event to the run log, and continue assertion evaluation normally.  If healed selector fails again, abort journey with status error (JOURNEY_STEP_UNREACHABLE) and notify workspace with a "Journey Setup Broken" alert rather than a "Pixel Broken" incident.
Single-Pass AI Self-Healing: If both primary_selector and fallback_selector throw TimeoutError (6,000ms per selector) and the page is NOT blocked by WAF or OOS:

- Capture fresh pruned DOM snapshot (max 12,000 chars).
- Invoke GPT-6.1 Terra once with the original natural_desc, failed selectors, and fresh DOM.
- If healed selector executes successfully, persist the updated primary_selector to journeys.steps_json, append a non-critical SELECTOR_HEALED event to the run log, and continue assertion evaluation normally.
- If healed selector fails again, abort journey with status error (JOURNEY_STEP_UNREACHABLE) and notify workspace with a "Journey Setup Broken" alert rather than a "Pixel Broken" incident.

### FS-04: Baseline Schema Diffing, Verification Gate & Incident State Machine (Maps to PRD FR-3)


#### FS-04.1 Assertion Evaluation Engine

For every completed step of a scheduled or webhook-triggered journey, the evaluator runs four deterministic checks against journeys.baseline_assertions:


| Assertion Type | Evaluation Logic | Failure Category | Severity |
| --- | --- | --- | --- |
| Required Event Presence | At least 1 intercepted request matches vendor + tag_id + event_name within the designated step. | missing_event | critical |
| Parameter Contract | For matched event, every key in required_params is present, non-empty, and satisfies type rule (numeric_gt_zero for value; 3-char uppercase ISO-4217 for currency; non-empty string for event_id). | param_drop | critical |
| Consent Compliance | Zero requests from forbidden_vendors occur in PRE_CONSENT or REJECT_ALL; gcs/gcd matches expected consent transition in ACCEPT_ALL. | pre_consent_leak or consent_mode_error | critical |
| Duplicate Guard | Count of identical vendor + tag_id + event_name hits in a single step does not exceed 1 (configurable up to max_fires). | duplicate_fire | warning |


#### FS-04.2 WAF Detection & 60-Second Confirmation Retry Gate

- WAF / Bot-Challenge Classifier: Before evaluating assertions, inspect HTTP status (403, 429, 503) and DOM signatures (#challenge-running, cf-turnstile, g-recaptcha, "Verify you are human", "Access Denied" with Akamai/Imperva headers). If detected, terminate run with status waf_blocked, suppress tracking alerts, and surface the domain's custom header whitelisting instructions (X-SignalGuard-Monitor / custom User-Agent).
- Mandatory 60-Second Confirmation Retry: If a scheduled run produces one or more assertion failures (and is NOT waf_blocked or blocked_oos), the system MUST NOT dispatch alerts immediately. Instead:  Persist run #1 with internal flag awaiting_confirmation = true.  Enqueue a confirmation job delayed by 60 seconds using a fresh browser context.  If run #2 passes all assertions, discard the transient failure (mark run #1 transient_recovered, zero alerts fired).  If run #2 fails on the same or any critical assertion, transition incident state to open and invoke FS-05 (AI Triage) and FS-06 (Alerting).
Mandatory 60-Second Confirmation Retry: If a scheduled run produces one or more assertion failures (and is NOT waf_blocked or blocked_oos), the system MUST NOT dispatch alerts immediately. Instead:

- Persist run #1 with internal flag awaiting_confirmation = true.
- Enqueue a confirmation job delayed by 60 seconds using a fresh browser context.
- If run #2 passes all assertions, discard the transient failure (mark run #1 transient_recovered, zero alerts fired).
- If run #2 fails on the same or any critical assertion, transition incident state to open and invoke FS-05 (AI Triage) and FS-06 (Alerting).

#### FS-04.3 Incident Lifecycle State Machine


| Current State | Trigger Event | Next State | System Side Effects |
| --- | --- | --- | --- |
| HEALTHY | Scheduled run #1 fails assertions | RETRY_PENDING | Enqueue 60s clean-session confirmation run. Zero alerts. |
| RETRY_PENDING | Confirmation run #2 passes | HEALTHY | Log transient recovery; clear pending flag. |
| RETRY_PENDING | Confirmation run #2 fails | OPEN | Create incidents row; call GPT-6.1 Terra for fix ticket; dispatch Slack + Email alert. |
| OPEN | Subsequent scheduled run fails with identical (journey_id, category) | OPEN | Update latest_run_id. Suppress duplicate notifications if notified_at is less than 24 hours ago. |
| OPEN | User clicks "Mute for 7 Days" | MUTED | Suppress notifications for 168 hours; continue recording runs. |
| OPEN or MUTED | Subsequent scheduled run passes all assertions | RESOLVED | Set resolved_at = now(); dispatch Slack + Email RESOLVED recovery notice (if previous state was OPEN). |
| Any State | WAF challenge or OOS SKU detected | BLOCKED_WAF or BLOCKED_OOS | Do NOT alter open tracking incidents; send distinct low-noise operational warning (debounced once per 72 hours). |


### FS-05: AI Root-Cause Triage & Developer Fix Tickets (Maps to PRD FR-4)


#### FS-05.1 Trigger & Grounded Context Assembly

GPT-6.1 Terra is invoked strictly once per newly opened incident (or when an existing open incident's failing category changes). Input payload is strictly bounded to:

- Last-known-good sanitized JSON payload (before_snapshot) for the failing step.
- Current failed sanitized JSON payload (after_snapshot) including gcs/gcd decoded output, detected CMP, and browser console error messages (capped at 15 lines).
- The violated baseline_assertions object.

#### FS-05.2 Strict Zod Response Contract

The LLM response MUST validate against the following JSON schema; if validation fails, retry once with error feedback, then fall back to a deterministic rule-based template (never leave an incident blank):

```
{
  "executive_impact": "Single plain-English sentence (max 180 chars) describing ad/compliance impact.",
  "technical_root_cause": "Grounded diagnosis referencing exact observed URLs, parameters, or consent codes (max 500 chars).",
  "remediation_steps": [
    "Ordered, concrete developer/GTM action step 1",
    "Ordered, concrete developer/GTM action step 2"
  ],
  "code_or_gtm_snippet": "Optional copy-paste gtag/fbq/GTM configuration snippet or null",
  "confidence": "high | medium"
}
```


#### FS-05.3 One-Click Markdown Export Format

Clicking "Copy Developer Ticket" copies a pre-formatted Markdown block containing: Incident Title, Severity, Domain & Journey URL, Timestamp (UTC), Executive Impact, Observed vs. Expected Payload Diff, Remediation Steps, and Deep Link to the SignalGuard run trace.


### FS-06: Alerting, Monday Morning Digest & CI/CD Deploy Webhooks (Maps to PRD FR-5)


#### FS-06.1 Instant Alert Channels

- Slack Incoming Webhook: Dispatched via HTTP POST using Slack Block Kit containing: colored sidebar attachment (#DC2626 Critical, #D97706 Warning, #16A34A Resolved), domain hostname, journey name, 1-sentence executive_impact, bulleted remediation_steps, and a primary action button (View Trace & Copy Fix). Timeout 5,000ms with 2 exponential retries.
- Transactional Email (Resend): Sent to Workspace Owner and opted-in members with subject [SignalGuard CRITICAL] {hostname}: {category_label}.

#### FS-06.2 Monday Morning Health Digest

- Schedule: Evaluated hourly by pg_cron; triggers for every paid workspace whose local time equals Monday 08:00 (workspaces.digest_day_hour + IANA timezone).
- Content: Aggregated 7-day metrics: Total Runs Executed, Overall Fleet Pass Rate (%), Domains 100% Healthy (count), Open Incidents requiring action (linked list), Resolved Incidents (count), and Auto-Healed Selectors (count). Sent even when zero failures occurred to reinforce continuous value.

#### FS-06.3 CI/CD Deploy Trigger Webhook (Agency & Scale Only)

- Endpoint: POST /api/v1/webhooks/trigger/{domain_id}
- Authentication: Authorization: Bearer sg_wh_<32-byte-secret> (stored hashed via SHA-256 in domains.webhook_token_hash; rotatable in UI).
- Behavior: Enqueues all is_active = true journeys for {domain_id} with run_type = 'webhook_deploy' and optional metadata (commit_sha, deploy_env from request body).
- Rate Limiting & Idempotency: Maximum 1 trigger per domain every 10 minutes. Requests arriving within the cooldown window return HTTP 429 with Retry-After header. Does not count against daily scheduled journey quota up to a fair-use cap of 10 webhook triggers / domain / day.

### FS-07: Shareable Audit Links & Agency Branded Status Pages (Maps to PRD FR-6)


#### FS-07.1 7-Day Free Shareable Audits

- Every unauthenticated homepage audit generates a 12-character URL-safe NanoID (public_slug) served at [https://signalguard.dev/audit/](https://signalguard.dev/audit/){public_slug}.
- Rendered via Next.js ISR (revalidate = 3600) with noindex, nofollow meta robots header to prevent search engines from indexing private client leaks.
- Claim Flow: If an authenticated paid user clicks "Monitor This Domain" on a free audit page, copy target_url into a new domain onboarding flow and set expires_at = null on the originating audit_runs row.
- Expiration: After 7 days (now() > expires_at), return an HTTP 410 styled page offering a 1-click "Run a Fresh 20-Second Scan on {hostname}" CTA.

#### FS-07.2 Agency Branded Client Status Pages (Agency & Scale)

- Accessible at [https://signalguard.dev/status/](https://signalguard.dev/status/){workspace_slug}/{client_slug} when domains.public_status_enabled = true.
- Displayed Elements: Agency uploaded logo (workspaces.brand_logo_url), client domain hostname, current live status badge, 30-day daily uptime bar chart (Green = 100% passed, Amber = warning/OOS, Red = confirmed incident, Gray = not monitored), last verified UTC timestamp, and fixed footer attribution ("24/7 Conversion & Consent Monitoring by SignalGuard").
- Optional Passcode Gate: If domains.status_passcode_hash is set, require a 6-character passcode before setting an HttpOnly, 24-hour signed session cookie granting read access.
- Data Minimization: Public status pages MUST NEVER expose raw network payloads, custom WAF header secrets, or Slack webhook URLs.

### FS-08: Multi-Tenancy, Paddle Billing & Plan Metering (Maps to PRD FR-7)


#### FS-08.1 Supabase Row-Level Security (RLS) Rules

Every tenant-scoped table (domains, journeys, audit_runs where workspace_id is not null, incidents) enforces RLS via a helper function checking active membership in workspace_members (auth.uid() = user_id AND workspace_id = row.workspace_id). Public audit and status endpoints query exclusively via a restricted server-side Service Role handler that projects only safe public columns.


#### FS-08.2 Paddle Webhook Lifecycle State Mapping

Endpoint POST /api/v1/webhooks/paddle MUST verify the Paddle-Signature HMAC-SHA256 header and process events idempotently via a paddle_events_processed(event_id primary key) table:


| Paddle Webhook Event | Workspace plan_tier Update | Operational Effect |
| --- | --- | --- |
| subscription.activated / subscription.created | Map price_id → site, agency, or scale. | Immediately unlock domain/journey quotas and enable scheduled crons. |
| subscription.updated (Upgrade) | Immediately elevate plan_tier. | Expand limits instantly. |
| subscription.updated (Downgrade) | Update plan_tier on effective billing date. | Non-destructive soft lock: if active domains exceed new tier limit, pause excess domains (oldest active retained first) and email owner to choose active domains. Historical data remains 100% readable. |
| subscription.past_due | Retain current plan_tier with billing_status = 'past_due'. | Display persistent amber payment banner; enforce 72-hour grace period. If unresolved after 72 hours, pause scheduled crons (preserve all configs/data). |
| subscription.canceled / subscription.paused | Set plan_tier = 'free', billing_status = 'canceled'. | Disable all scheduled crons, deploy webhooks, and branded status pages; preserve read-only history for 30 days. |


## 4. Data Dictionary & Input Validation Rules


| Field Name | Context | Type & Format | Validation Constraints | Exact Error Code & Message |
| --- | --- | --- | --- | --- |
| target_url | Free Audit / Journey | string (URL) | Valid http/https, max 2048 chars, public DNS only. | ERR_INVALID_URL: "Enter a valid public website URL (e.g., https://store.com)." |
| hostname | Add Domain | string | Valid FQDN, unique per workspace_id, lowercase normalized. | ERR_DUPLICATE_DOMAIN: "This domain is already monitored in your workspace." |
| steps_json | Journey Builder | JSON Array | Min 1 item, max 6 items; each natural_desc 5–240 chars. | ERR_STEPS_RANGE: "A journey must contain between 1 and 6 steps." |
| schedule_cron | Journey Settings | string | Restricted to curated daily/6h/12h presets in v1.0 (no arbitrary per-minute cron). | ERR_INVALID_SCHEDULE: "Select a supported monitoring interval." |
| slack_webhook_url | Workspace Alerts | string (URL) | Must match ^https:\/\/hooks\.slack\.com\/services\/[A-Z0-9\/]+$. | ERR_INVALID_SLACK_URL: "Paste a valid Slack Incoming Webhook URL starting with https://hooks.slack.com/services/." |
| custom_header_key | Domain WAF Settings | string | Optional; must match ^[A-Za-z0-9-]+$, max 64 chars, disallow Host, Authorization, Cookie. | ERR_FORBIDDEN_HEADER: "Header name is invalid or reserved." |
| brand_logo_url | Agency Branding | file → R2 URL | PNG, SVG (sanitized), or WebP; max 512 KB; max dimensions 600x200px. | ERR_INVALID_LOGO: "Upload a PNG, WebP, or SVG logo under 512 KB." |


## 5. Core REST API Interface Contracts


| Method & Route | Auth | Request Payload (Summary) | Success Response | Key Error Codes |
| --- | --- | --- | --- | --- |
| POST /api/v1/audits/public | Turnstile | { target_url, turnstile_token, region? } | 202 { audit_id, public_slug, stream_url } | 400, 429 |
| GET /api/v1/audits/{id}/stream | Public / Session | — | 200 text/event-stream (phase, result, error) | 404 |
| GET /api/v1/audits/public/{slug} | Public | — | 200 { target_url, health_score, cmp_detected, consent_results, preview_fix } | 404, 410 |
| POST /api/v1/domains | Session | { hostname, custom_user_agent?, custom_header_key?, custom_header_val? } | 201 { domain } | 403, 409, 422 |
| POST /api/v1/journeys/calibrate | Session | { domain_id, start_url, steps: [{ natural_desc }] } | 202 { calibration_job_id, stream_url } | 403, 422 |
| POST /api/v1/journeys | Session | { domain_id, name, start_url, steps_json, baseline_assertions, schedule_preset } | 201 { journey } | 403, 422 |
| POST /api/v1/journeys/{id}/run | Session | { reason: "manual" } | 202 { run_id } | 404, 429 |
| PATCH /api/v1/incidents/{id} | Session | `{ status: "muted" | "open" }` | 200 { incident } |
| POST /api/v1/webhooks/trigger/{domain_id} | sg_wh_* Bearer | { commit_sha?, deploy_env? } | 202 { triggered_run_ids: [] } | 401, 403, 429 |
| POST /api/v1/webhooks/paddle | Paddle HMAC | Raw Paddle Event JSON | 200 { received: true } | 401 |


## 6. Exception Handling & Edge-Case Matrix


| Edge Case ID | Failure Scenario | Expected System Behavior | User-Facing Status / Notification |
| --- | --- | --- | --- |
| EC-01 | Target site presents Cloudflare Turnstile / Akamai bot challenge. | Abort journey cleanly; classify run as waf_blocked; do NOT retry infinitely and do NOT open a tracking incident. | Status badge WAF Blocked with 1-click copy guide to whitelist X-SignalGuard-Monitor. |
| EC-02 | Target storefront has no cookie consent banner. | Complete PRE_CONSENT; skip click actions for REJECT_ALL and ACCEPT_ALL (NO_CMP_DETECTED); apply -10 score warning if ad pixels fire. | Clear banner: "No CMP banner detected. Ad pixels fire immediately on page load." |
| EC-03 | CMP banner renders inside a cross-origin iframe or closed Shadow DOM. | Registry entries use Playwright frameLocator for known iframe CMPs (Sourcepoint, Didomi, Quantcast); if unclickable after 4,000ms, mark CMP_INTERACTION_FAILED without crashing State 1. | State 1 (PRE_CONSENT) still reported in full; States 2–3 display "CMP banner detected but blocked automated click." |
| EC-04 | Monitored product SKU goes Out of Stock on Shopify. | Detect disabled / "Sold Out" button before click; halt journey as blocked_oos; bypass AI self-healing and incident engine. | Low-noise email/Slack warning (max once/72h): "Test SKU is out of stock—update product URL to resume checkout checks." |
| EC-05 | Cloudflare Browser Run hits 30s timeout or crashes mid-run. | finally block closes browser; enqueue 1 automatic infrastructure retry via dead-letter queue; log internal alert if worker error rate exceeds 5%. | Free scan displays "Site responded too slowly to audit—try again." Paid runs retry silently. |
| EC-06 | GPT-6.1 Terra API times out or returns malformed JSON during incident triage. | Retry LLM call once (8s timeout); on second failure, populate ai_summary and ai_fix_markdown using deterministic per-category fallback templates so alerting is never delayed. | Slack/Email alert fires on schedule with exact payload diff and standard remediation checklist. |
| EC-07 | Storefront uses Server-Side GTM (sGTM) on a custom subdomain ([metrics.store.com/g/collect](https://metrics.store.com/g/collect)). | GA4 parser matches /g/collect path with query parameters v=2 and tid=G- regardless of hostname, capturing first-party sGTM hits seamlessly. | Tagged cleanly in report as GA4 (First-Party / sGTM Endpoint). |
| EC-08 | Paddle delivers webhook events out of chronological order. | Compare incoming occurred_at timestamp against workspaces.billing_updated_at; ignore stale events while returning HTTP 200 to stop Paddle retries. | Zero disruption to active workspace entitlements. |


## 7. Requirements Traceability Matrix (RTM)


| PRD Requirement | FSD Specification | Primary Database / API Artifact | QA Verification Criteria |
| --- | --- | --- | --- |
| FR-1 3-State Consent & Network Auditor | FS-01, FS-02 | audit_runs, POST /api/v1/audits/public | Verified across 20 live storefronts using Top-10 CMPs; P95 completion under 25s; deterministic score matches deduction table. |
| FR-2 Plain-English Journey Builder & Self-Healing | FS-03 | journeys, POST /api/v1/journeys/calibrate | Healthy scheduled run logs 0 LLM calls; mutated CSS button class recovers via single-pass self-heal without false alert. |
| FR-3 Baseline Diffing & False-Positive Suppression | FS-04 | incidents, Retry Queue | Simulated single-run timeout recovers on 60s retry with 0 Slack alerts; simulated pixel deletion opens incident after run #2. |
| FR-4 AI Root-Cause Triage & Fix Tickets | FS-05 | incidents.ai_* columns | Output validates against Zod schema; copy button produces clean Markdown; fallback template triggers cleanly when LLM mocked to 500. |
| FR-5 Alerts, Monday Digest & Deploy Webhooks | FS-06 | POST /api/v1/webhooks/trigger/{domain_id} | Slack Block Kit renders cleanly; duplicate alerts suppressed within 24h; Monday digest fires at workspace 08:00 local time. |
| FR-6 Shareable Audits & Agency Status Pages | FS-07 | /audit/{slug}, /status/{ws}/{client} | Expired free link returns HTTP 410; passcode-protected status page blocks unauthenticated reads; zero PII/secrets leaked in HTML/JSON. |
| FR-7 Auth, Multi-Tenancy & Paddle Billing | FS-08, Section 2.2 | workspaces, POST /api/v1/webhooks/paddle | Cross-tenant RLS read attempt returns 0 rows; past_due triggers 72h grace period; downgrade soft-locks excess domains non-destructively. |
| NFR Security, PII & Abuse Guardrails | FS-01.1, FS-02.3 | Worker Redaction & SSRF Middleware | Requests to [http://169.254.169.254](http://169.254.169.254) or [http://127.0.0.1](http://127.0.0.1) rejected with 400; em= and email strings never appear in DB or R2 JSON. |
