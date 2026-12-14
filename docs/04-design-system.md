# Product Design Document (PDD): SignalGuard (v1.0 MVP)


| Document Attribute | Specification |
| --- | --- |
| Document ID | SG-DES-001 |
| Version | 1.0 (Design System & Screen Blueprint for v1.0 Engineering Build) |
| Parent Documents | SignalGuard PRD v1.0 & FSD SG-FSD-001 |
| Owner | Chief Design Officer |
| Design Direction | Clinical Bauhaus Telemetry — Minimalist, High-Contrast, Zero-Clutter |
| Implementation Baseline | Next.js (App Router), Tailwind CSS, Radix UI Primitives, Framer Motion, JetBrains Mono + Inter |


## 1. Design Philosophy & Visual Identity

Enterprise tag-governance tools (ObservePoint, DataTrue, Privado) look like legacy 2014 compliance spreadsheets—dense navigation trees, competing gradients, and diagnostic noise that forces marketing operators to hunt for answers. SignalGuard wins trust in under three seconds by looking like a precision medical instrument crossed with modern developer infrastructure (think Linear, Vercel, and Stripe Docs).


### 1.1 Four Non-Negotiable Design Tenets

- Form Follows Telemetry (Bauhaus Discipline): Every pixel on screen must earn its place by communicating state, evidence, or an immediate action. Eliminate decorative gradients, redundant card borders, drop-shadow bloat, and vanity summary widgets. Rely on typographic hierarchy, strict grid alignment, and generous whitespace.
- Color Is Reserved Strictly for Status: The interface canvas is fiercely monochromatic (crisp alabaster white, architectural slate, and jet ink). Saturated red, amber, and emerald appear exclusively to encode live compliance and tracking states (LEAK, WARNING, HEALTHY). When an operator glances at a dashboard and sees zero red, their nervous system registers safety immediately.
- 3-Second Diagnostic Hierarchy: Every audit or incident view enforces a strict visual reading order: Verdict (Health Score + 1-sentence executive impact) → Evidence (3-State Consent Matrix + exact intercepted endpoint) → Action (Copy-paste Developer Fix Ticket). Raw JSON payloads remain tucked inside collapsible technical drawers.
- Agency Prestige by Default: Public audit reports (/audit/{slug}) and client status pages (/status/{ws}/{client}) double as sales collateral for boutique agencies pitching five-figure retainers. These surfaces must feel editorial, authoritative, and calm—never pushy or cluttered with pop-ups.

### 1.2 Brand Mark & Visual Signature

- Logomark Concept: A clean geometric triad composed of three aligned vertical Swiss-grid pillars inside an open square frame—representing the three isolated browser consent states (Pre-Consent, Reject All, Accept All). The first pillar sits hollow (blocked), the second muted, and the third solid ink. Renders crisply at 16px favicon scale and single-color monochrome inside Slack icons and client status footers.
- Tone of Microcopy: Objective, calm, and surgical. Never alarmist ("OH NO! YOU ARE BREAKING GDPR!"). Use clinical diagnostic phrasing ("Meta Pixel fired 2 events prior to consent interaction" or "10 client funnels verified healthy across 270 runs").

## 2. Design System Foundations & Token Architecture


### 2.1 Color System (Light-First Diagnostic Precision)

SignalGuard defaults to a High-Contrast Daylight Canvas for public audit links, agency client pages, and primary workspaces (matching high readability in agency client meetings and email digests), with a single semantic token architecture that maps cleanly to an optional Console Dark Mode for engineering users.


| Token Role | Light Mode Hex | Dark Mode Hex | Strict Functional Usage |
| --- | --- | --- | --- |
| --bg-canvas | #FAFAFA | #09090B | Primary page canvas; subtle off-white reduces eye strain. |
| --bg-surface | #FFFFFF | #111113 | Elevated primary containers (Audit Matrix, Tables, Modals). |
| --bg-subtle | #F4F4F5 | #18181B | Technical drawers, code snippets, table header bands. |
| --border-hairline | #E4E4E7 | #27272A | Crisp 1px structural grid dividers (preferred over shadows). |
| --border-strong | #D4D4D8 | #3F3F46 | Focused inputs, active state framing, primary buttons. |
| --ink-primary | #09090B | #FAFAFA | Headings, score numerals, primary domain names. |
| --ink-secondary | #52525B | #A1A1AA | Supporting labels, timestamps, muted metadata. |
| --ink-tertiary | #71717A | #71717A | Placeholders, disabled controls, footer attributions. |
| --brand-action | #09090B | #FAFAFA | Primary CTA buttons (high-contrast monochrome black/white). |
| --status-critical | #DC2626 | #EF4444 | Pre-consent leaks, missing critical conversion events, score 0–59. |
| --status-critical-bg | #FEF2F2 | #2A1215 | Subtle critical badge tint and diff removal lines. |
| --status-warning | #D97706 | #F59E0B | Duplicate tags, missing event_id, WAF blocked, OOS, score 60–89. |
| --status-warning-bg | #FFFBEB | #271C0B | Subtle warning badge tint and past_due billing banners. |
| --status-healthy | #059669 | #10B981 | Verified healthy checks, resolved incidents, score 90–100. |
| --status-healthy-bg | #ECFDF5 | #0A241B | Subtle healthy badge tint and diff addition lines. |
| --status-info | #2563EB | #3B82F6 | Auto-healed selector notices, active SSE streaming step indicator. |


### 2.2 Typography Scale & Pairing

Pair a neo-grotesque geometric sans-serif (Inter) for UI clarity with a precision monospace (JetBrains Mono) for network endpoints, pixel IDs, consent strings (G111, 11p1p1p1p5), and numeric telemetry. Apply font-variant-numeric: tabular-nums to all scores, timestamps, latencies, and run counts so columns align vertically to the pixel.


| Style Token | Font Family | Size / Line-Height | Weight | Tracking | Application |
| --- | --- | --- | --- | --- | --- |
| display-hero | Inter | 44px / 1.1 | 600 | -0.03em | Homepage scanner headline & public audit hero. |
| display-score | JetBrains Mono | 48px / 1.0 | 700 | -0.04em | 0–100 Health Score primary numeral. |
| heading-lg | Inter | 24px / 1.25 | 600 | -0.02em | Page titles, Domain view headers. |
| heading-md | Inter | 16px / 1.4 | 600 | -0.01em | Section headers, Matrix column headers, Modal titles. |
| body-default | Inter | 14px / 1.55 | 400 | 0em | Executive impact summaries, remediation steps, forms. |
| body-compact | Inter | 13px / 1.45 | 500 | 0em | Table cells, sidebar navigation items, button labels. |
| mono-telemetry | JetBrains Mono | 12px / 1.5 | 500 | 0em | gcs/gcd codes, G-XXXX IDs, URLs, JSON payload diffs. |
| micro-label | Inter | 11px / 1.2 | 600 | +0.06em | Uppercase metadata headers (PRE-CONSENT, SEVERITY). |


### 2.3 Spatial Grid, Radii & Elevation Rules

- Base Unit: 4px micro-step / 8px primary rhythm.
- Container Widths: Public PLG audit reports cap at 1120px centered for effortless scanning; Authenticated Fleet Dashboard spans up to 1360px (220px fixed left rail + fluid content canvas).
- Border Radius: Disciplined architectural geometry—6px (rounded-md) for buttons, inputs, and status badges; 10px (rounded-lg) for primary structural cards and matrix panels; 9999px strictly for live status dots.
- Elevation: Flat by default using 1px solid var(--border-hairline). Reserve subtle shadow (0 8px 24px -6px rgba(9,9,11,0.08)) exclusively for floating popovers, command palettes, and modals.

### 2.4 Core Tailwind CSS v4 Token Block (Engineering Handoff)

```
@theme {
  --font-sans: "Inter", -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;

  --color-canvas: #fafafa;
  --color-surface: #ffffff;
  --color-subtle: #f4f4f5;
  --color-border-hairline: #e4e4e7;
  --color-ink-primary: #09090b;
  --color-ink-secondary: #52525b;

  --color-status-critical: #dc2626;
  --color-status-critical-bg: #fef2f2;
  --color-status-warning: #d97706;
  --color-status-warning-bg: #fffbeb;
  --color-status-healthy: #059669;
  --color-status-healthy-bg: #ecfdf5;
  --color-status-info: #2563eb;

  --radius-control: 6px;
  --radius-panel: 10px;
}
```


## 3. Information Architecture & Navigation Topology

SignalGuard operates across two deliberately separated surfaces: an ultra-fast Public PLG Surface (zero navigation friction) and a calm Authenticated Operations Console (flat two-level navigation).


### 3.1 Public PLG Surface Routes

- / (Homepage Live Scanner): Minimal top bar (Logomark, Pricing, Sign In) + immediate centered URL scanner hero. Zero distracting marketing carousel above the fold.
- /audit/{public_slug} (7-Day Shareable Audit Report): Dedicated diagnostic sheet designed to be pasted straight into prospect emails and Reddit threads.
- /status/{workspace_slug}/{client_slug} (Agency Branded Status Page): Stripped of all SignalGuard marketing chrome; highlights Agency logo at top and clean SignalGuard attribution link in the footer.
- /tools/{tool-slug} (4 Programmatic SEO Utilities): Dedicated single-purpose entry points (ga4-consent-mode-v2-checker, meta-pixel-leak-scanner, shopify-tag-health-test, cookiebot-breakage-auditor) sharing the exact live scanner component with contextual framing copy underneath.

### 3.2 Authenticated App Shell Navigation

Fixed 220px left rail (collapses to top drawer on narrow viewports) containing only five top-level destinations—zero nested accordions:

- Overview (Fleet): All monitored domains, 30-day pulse bars, active incident counts, and quick "Run Scan" triggers.
- Incidents: Active and resolved anomalies ordered by severity, with one-click developer ticket handoff.
- Journeys: Multi-step funnel definitions, calibration dry-runs, and baseline schema assertions.
- Alerts & Webhooks: Slack Incoming Webhook setup, Resend digest schedule (MON_08), and CI/CD deploy webhook keys.
- Workspace & Billing: Plan tier metering bars (e.g., 7 / 10 Domains), Agency logo upload, custom status slugs, team seats, and Paddle customer portal launcher.

## 4. Screen-by-Screen UX Blueprints


### Screen 1: Zero-Signup Homepage & Progressive 20-Second Audit Stream (/)

Design Objective: Convert cold organic searchers and agency visitors into live audit completions within 10 seconds of landing—without asking for an email or credit card.

- Above-the-Fold Layout (Centered Single Column, max-w-3xl):  Headline: "Catch broken ad pixels and pre-consent leaks before they burn spend." (display-hero)  Subhead: "Paste any store URL. We test GA4, Meta, Google Ads, and TikTok across Pre-Consent, Reject All, and Accept All in 20 seconds."  Primary Scanner Bar: Single oversized architectural input (56px height, 1px crisp border, focus ring 2px #09090B) with integrated https:// prefix, subtle Region selector pill (EU / US default), and high-contrast black submit button (Run 3-State Audit →). Invisible Cloudflare Turnstile executes seamlessly on submit.  Trust Strip (Below Input): Three muted inline chips: Zero code install · Top 25 CMPs auto-tested · Shareable 7-day link.
Above-the-Fold Layout (Centered Single Column, max-w-3xl):

- Headline: "Catch broken ad pixels and pre-consent leaks before they burn spend." (display-hero)
- Subhead: "Paste any store URL. We test GA4, Meta, Google Ads, and TikTok across Pre-Consent, Reject All, and Accept All in 20 seconds."
- Primary Scanner Bar: Single oversized architectural input (56px height, 1px crisp border, focus ring 2px #09090B) with integrated https:// prefix, subtle Region selector pill (EU / US default), and high-contrast black submit button (Run 3-State Audit →). Invisible Cloudflare Turnstile executes seamlessly on submit.
- Trust Strip (Below Input): Three muted inline chips: Zero code install · Top 25 CMPs auto-tested · Shareable 7-day link.
- Progressive Live Execution State (0–20 Seconds via SSE):  Upon submit, the hero smoothly transitions into a structured 5-Checkpoint Telemetry Rail so the user feels tangible mechanical work happening rather than staring at a generic spinner:  Launching isolated EU headless browser (Active pulse)  Inspecting Pre-Consent network requests & cookies  Detecting CMP banner & executing Reject All  Executing Accept All & reading window.dataLayer  Decoding Consent Mode v2 (gcs/gcd) & scoring health  Each completed checkpoint snaps to a crisp green check with real millisecond latency (1.8s) and live discovered metadata (e.g., Detected: Cookiebot CMP).
Progressive Live Execution State (0–20 Seconds via SSE):

- Upon submit, the hero smoothly transitions into a structured 5-Checkpoint Telemetry Rail so the user feels tangible mechanical work happening rather than staring at a generic spinner:  Launching isolated EU headless browser (Active pulse)  Inspecting Pre-Consent network requests & cookies  Detecting CMP banner & executing Reject All  Executing Accept All & reading window.dataLayer  Decoding Consent Mode v2 (gcs/gcd) & scoring health
Upon submit, the hero smoothly transitions into a structured 5-Checkpoint Telemetry Rail so the user feels tangible mechanical work happening rather than staring at a generic spinner:

- Launching isolated EU headless browser (Active pulse)
- Inspecting Pre-Consent network requests & cookies
- Detecting CMP banner & executing Reject All
- Executing Accept All & reading window.dataLayer
- Decoding Consent Mode v2 (gcs/gcd) & scoring health
- Each completed checkpoint snaps to a crisp green check with real millisecond latency (1.8s) and live discovered metadata (e.g., Detected: Cookiebot CMP).

### Screen 2: The 3-State Diagnostic Audit Report (/audit/{public_slug})

Design Objective: Deliver instant executive comprehension for a store founder alongside verifiable network proof for a GTM engineer—while driving two key PLG conversions (Copy Link + Activate Daily Funnel Monitoring).

- Zone 1: Executive Verdict Header (Sticky Compact Summary Bar):  Left: Target domain favicon + hostname (storefront.com), UTC scan timestamp, detected CMP badge (CMP: Cookiebot), and exit region (EU-West).  Center-Left: Geometric Health Score Ring (0–100) paired with explicit status pill (CRITICAL RISK, NEEDS ATTENTION, or HEALTHY) and plain-English 1-line summary (e.g., "2 ad pixels fired before user consent; Meta AddToCart missing event_id.").  Right (Dual Primary Actions): Secondary outlined button Copy Shareable Link (7d) + Primary black CTA Monitor Checkout Funnel →.
Zone 1: Executive Verdict Header (Sticky Compact Summary Bar):

- Left: Target domain favicon + hostname (storefront.com), UTC scan timestamp, detected CMP badge (CMP: Cookiebot), and exit region (EU-West).
- Center-Left: Geometric Health Score Ring (0–100) paired with explicit status pill (CRITICAL RISK, NEEDS ATTENTION, or HEALTHY) and plain-English 1-line summary (e.g., "2 ad pixels fired before user consent; Meta AddToCart missing event_id.").
- Right (Dual Primary Actions): Secondary outlined button Copy Shareable Link (7d) + Primary black CTA Monitor Checkout Funnel →.
- Zone 2: The 3-State Consent Matrix (Hero Structural Component):  Three equal-width architectural columns side-by-side (grid-cols-1 lg:grid-cols-3, 1px hairline borders, zero cluttered shadows):  Column 1: 01 · PRE-CONSENT (Zero interaction) — Lists every tag/pixel intercepted before clicking anything. Any Meta/TikTok/Google Ads fire or granted GA4 G111 ping surfaces at the top in a crisp --status-critical-bg row with LEAK (-35) pill.  Column 2: 02 · REJECT ALL (Clicked Deny/Reject) — Shows whether tags cleanly silenced after refusal. Highlights residual fires as REJECT LEAK (-30).  Column 3: 03 · ACCEPT ALL (Clicked Allow All) — Confirms expected conversion tags (GA4, Google Ads, Meta, TikTok) fired cleanly once, displays decoded gcs/gcd consent transition pills, and flags duplicates (DUPLICATE ×2) or missing event_id.
Zone 2: The 3-State Consent Matrix (Hero Structural Component):

- Three equal-width architectural columns side-by-side (grid-cols-1 lg:grid-cols-3, 1px hairline borders, zero cluttered shadows):  Column 1: 01 · PRE-CONSENT (Zero interaction) — Lists every tag/pixel intercepted before clicking anything. Any Meta/TikTok/Google Ads fire or granted GA4 G111 ping surfaces at the top in a crisp --status-critical-bg row with LEAK (-35) pill.  Column 2: 02 · REJECT ALL (Clicked Deny/Reject) — Shows whether tags cleanly silenced after refusal. Highlights residual fires as REJECT LEAK (-30).  Column 3: 03 · ACCEPT ALL (Clicked Allow All) — Confirms expected conversion tags (GA4, Google Ads, Meta, TikTok) fired cleanly once, displays decoded gcs/gcd consent transition pills, and flags duplicates (DUPLICATE ×2) or missing event_id.
Three equal-width architectural columns side-by-side (grid-cols-1 lg:grid-cols-3, 1px hairline borders, zero cluttered shadows):

- Column 1: 01 · PRE-CONSENT (Zero interaction) — Lists every tag/pixel intercepted before clicking anything. Any Meta/TikTok/Google Ads fire or granted GA4 G111 ping surfaces at the top in a crisp --status-critical-bg row with LEAK (-35) pill.
- Column 2: 02 · REJECT ALL (Clicked Deny/Reject) — Shows whether tags cleanly silenced after refusal. Highlights residual fires as REJECT LEAK (-30).
- Column 3: 03 · ACCEPT ALL (Clicked Allow All) — Confirms expected conversion tags (GA4, Google Ads, Meta, TikTok) fired cleanly once, displays decoded gcs/gcd consent transition pills, and flags duplicates (DUPLICATE ×2) or missing event_id.
- Zone 3: Consent Mode v2 Decoded Table & Evidence Drawer:  Compact 4-signal horizontal grid (ad_storage, analytics_storage, ad_user_data, ad_personalization) showing exact transitions (Denied → Granted) beside the raw monospace gcs and gcd strings and the mandatory FSD diagnostic tooltip.  Clicking any tag row expands a clean --bg-subtle drawer displaying sanitized request URL, extracted parameters (tid, en, value, currency, event_id), and window.dataLayer events (with [REDACTED_PII] explicitly marked where scrubbed).
Zone 3: Consent Mode v2 Decoded Table & Evidence Drawer:

- Compact 4-signal horizontal grid (ad_storage, analytics_storage, ad_user_data, ad_personalization) showing exact transitions (Denied → Granted) beside the raw monospace gcs and gcd strings and the mandatory FSD diagnostic tooltip.
- Clicking any tag row expands a clean --bg-subtle drawer displaying sanitized request URL, extracted parameters (tid, en, value, currency, event_id), and window.dataLayer events (with [REDACTED_PII] explicitly marked where scrubbed).
- Zone 4: AI Root-Cause Fix Preview & Funnel Conversion Gate:  Issue #1 (Fully Unlocked on Free Tier): Renders the complete AI Remediation Card with copyable GTM/code fix so visitors immediately experience product quality.  Issues #2+ & Deep Funnel Callout: Clean architectural divider presenting a non-aggressive conversion card: "Homepage audited. Your Add-to-Cart, Lead Form, and Checkout events are currently unmonitored." Lists the 3 unlocked automated checks and launches Paddle checkout ($39 Site / $99 Agency).
Zone 4: AI Root-Cause Fix Preview & Funnel Conversion Gate:

- Issue #1 (Fully Unlocked on Free Tier): Renders the complete AI Remediation Card with copyable GTM/code fix so visitors immediately experience product quality.
- Issues #2+ & Deep Funnel Callout: Clean architectural divider presenting a non-aggressive conversion card: "Homepage audited. Your Add-to-Cart, Lead Form, and Checkout events are currently unmonitored." Lists the 3 unlocked automated checks and launches Paddle checkout ($39 Site / $99 Agency).

### Screen 3: Agency Portfolio Fleet Overview (/dashboard)

Design Objective: Let an agency owner managing 10–30 client domains verify fleet-wide health in 5 seconds every Monday morning.

- Top KPI Strip (4 Minimal Hairline Cells — No Pie Charts):  Fleet Health (98.4% passed last 7d) | Active Incidents (2 highlighted red only when greater than 0) | Monitored Domains (8 / 10) | Next Scheduled Sweep (Tomorrow 06:00 UTC).
Top KPI Strip (4 Minimal Hairline Cells — No Pie Charts):

- Fleet Health (98.4% passed last 7d) | Active Incidents (2 highlighted red only when greater than 0) | Monitored Domains (8 / 10) | Next Scheduled Sweep (Tomorrow 06:00 UTC).
- Primary Fleet Table (High-Density Scannable Grid):  Columns: Domain & CMP | Health Score | 30-Day Pulse Bar (30 crisp 4px × 18px vertical ticks color-coded green/amber/red/gray) | Active Journeys | Open Issues | Client Status Page (live external link icon) | Actions (Run Now, Settings).  Sorting Rule: Domains with OPEN critical incidents automatically pin to the top of the table; healthy domains sit calmly below in alphabetical order.
Primary Fleet Table (High-Density Scannable Grid):

- Columns: Domain & CMP | Health Score | 30-Day Pulse Bar (30 crisp 4px × 18px vertical ticks color-coded green/amber/red/gray) | Active Journeys | Open Issues | Client Status Page (live external link icon) | Actions (Run Now, Settings).
- Sorting Rule: Domains with OPEN critical incidents automatically pin to the top of the table; healthy domains sit calmly below in alphabetical order.
- Subtle Billing / Operational Banners: Appears cleanly above the table only when triggered (e.g., Paddle past_due amber grace-period countdown or WAF Blocked domain setup warning).

### Screen 4: Plain-English Journey Builder & Calibration Canvas (/domains/{id}/journeys/new)

Design Objective: Replace ObservePoint's dreaded CSS-selector coding with an intuitive 3-minute setup flow that locks deterministic baselines with zero ambiguity.

- Split-Pane Workspace (45% Left Authoring / 55% Right Live Calibration Preview):  Left Pane — Natural-Language Steps:  Template quick-pick pills at top: Shopify Checkout Funnel, B2B Lead Form, Custom Flow.  Target Start URL input + explicit inline security notice (per FSD FS-02.3): "Synthetic journeys stop at checkout initiation—never enter real credit card numbers or live customer passwords."  Ordered list of 1 to 6 plain-English step cards (Step 1 → Step 6) with drag handles and concise inputs (e.g., "Click Add to Cart button").  Primary action: Run Calibration Dry-Run.  Right Pane — Live Calibration Output & Baseline Locker:  Streams step-by-step execution screenshots (zoomable R2 WebP thumbnails) alongside discovered vendor events per step.  Baseline Assertion Toggles: Next to every discovered event (Meta · AddToCart, GA4 · add_to_cart), users toggle simple switches: Require Event, Require value greater than 0, Require event_id, Block duplicates.  Advanced Drawer (Collapsed by Default): Reveals the GPT-6.1 Terra-compiled primary_selector and fallback_selector so technical users can inspect or manually override selectors if desired.  Bottom bar pins Lock Baseline & Activate Daily Schedule with interval selector (Daily 06:00, Every 12h, Every 6h).
Split-Pane Workspace (45% Left Authoring / 55% Right Live Calibration Preview):

- Left Pane — Natural-Language Steps:  Template quick-pick pills at top: Shopify Checkout Funnel, B2B Lead Form, Custom Flow.  Target Start URL input + explicit inline security notice (per FSD FS-02.3): "Synthetic journeys stop at checkout initiation—never enter real credit card numbers or live customer passwords."  Ordered list of 1 to 6 plain-English step cards (Step 1 → Step 6) with drag handles and concise inputs (e.g., "Click Add to Cart button").  Primary action: Run Calibration Dry-Run.
Left Pane — Natural-Language Steps:

- Template quick-pick pills at top: Shopify Checkout Funnel, B2B Lead Form, Custom Flow.
- Target Start URL input + explicit inline security notice (per FSD FS-02.3): "Synthetic journeys stop at checkout initiation—never enter real credit card numbers or live customer passwords."
- Ordered list of 1 to 6 plain-English step cards (Step 1 → Step 6) with drag handles and concise inputs (e.g., "Click Add to Cart button").
- Primary action: Run Calibration Dry-Run.
- Right Pane — Live Calibration Output & Baseline Locker:  Streams step-by-step execution screenshots (zoomable R2 WebP thumbnails) alongside discovered vendor events per step.  Baseline Assertion Toggles: Next to every discovered event (Meta · AddToCart, GA4 · add_to_cart), users toggle simple switches: Require Event, Require value greater than 0, Require event_id, Block duplicates.  Advanced Drawer (Collapsed by Default): Reveals the GPT-6.1 Terra-compiled primary_selector and fallback_selector so technical users can inspect or manually override selectors if desired.  Bottom bar pins Lock Baseline & Activate Daily Schedule with interval selector (Daily 06:00, Every 12h, Every 6h).
Right Pane — Live Calibration Output & Baseline Locker:

- Streams step-by-step execution screenshots (zoomable R2 WebP thumbnails) alongside discovered vendor events per step.
- Baseline Assertion Toggles: Next to every discovered event (Meta · AddToCart, GA4 · add_to_cart), users toggle simple switches: Require Event, Require value greater than 0, Require event_id, Block duplicates.
- Advanced Drawer (Collapsed by Default): Reveals the GPT-6.1 Terra-compiled primary_selector and fallback_selector so technical users can inspect or manually override selectors if desired.
- Bottom bar pins Lock Baseline & Activate Daily Schedule with interval selector (Daily 06:00, Every 12h, Every 6h).

### Screen 5: Incident Triage & One-Click Developer Handoff (/incidents/{id})

Design Objective: Eliminate the translation gap between PPC marketers and developers by turning raw network regressions into a 10-second copy-paste engineering ticket.

- Incident Header: High-contrast severity pill (CRITICAL · PRE-CONSENT LEAK or MISSING EVENT), domain + journey name, confirmation badge ("Verified across 2 clean runs · 60s apart"—building total confidence against false positives), and secondary controls (Mute 7 Days, Re-run Verification Now).
- Primary Focal Card — AI Remediation Ticket:  Elevated 1px crisp bordered card with prominent top-right black button: Copy Developer Ticket (Markdown).  Executive Impact: Bold 1-sentence summary.  Technical Root Cause: Grounded diagnostic citing exact endpoints and consent flags.  Remediation Checklist: Numbered concrete GTM/Shopify/code steps.  Code / GTM Snippet: Monospace syntax-highlighted block with individual copy button.
Primary Focal Card — AI Remediation Ticket:

- Elevated 1px crisp bordered card with prominent top-right black button: Copy Developer Ticket (Markdown).
- Executive Impact: Bold 1-sentence summary.
- Technical Root Cause: Grounded diagnostic citing exact endpoints and consent flags.
- Remediation Checklist: Numbered concrete GTM/Shopify/code steps.
- Code / GTM Snippet: Monospace syntax-highlighted block with individual copy button.
- Side-by-Side Payload Diff Viewer (Below Ticket):  Clean GitHub-style unified/split JSON diff comparing Last Known Good Run (left, green highlights) against Confirmed Failed Run (right, red highlights)—instantly proving missing value, dropped event_id, or flipped gcs codes without scrolling through raw HAR logs.
Side-by-Side Payload Diff Viewer (Below Ticket):

- Clean GitHub-style unified/split JSON diff comparing Last Known Good Run (left, green highlights) against Confirmed Failed Run (right, red highlights)—instantly proving missing value, dropped event_id, or flipped gcs codes without scrolling through raw HAR logs.

### Screen 6: Agency Branded Client Status Page (/status/{workspace_slug}/{client_slug})

Design Objective: Provide clients with serene, transparent proof of agency diligence while driving passive B2B referrals back to SignalGuard.

- Header: Uploaded Agency Logo (max-h-10, crisp framing) on the left + "Live Tracking & Consent Status" subtitle on the right.
- Hero Status Banner: Monolithic calm card displaying current status (All Conversion Tags & Consent Checks Passing), client domain, and exact last-verified timestamp (Verified 2h ago · EU & US).
- 30-Day Uptime Visualization: Single wide horizontal bar of 30 daily interactive blocks per monitored journey (Homepage 3-State Consent, Add-to-Cart Funnel, Checkout Initiation). Hovering any block opens a minimal tooltip showing date, pass count, and consent compliance result—never leaking raw payloads or secrets.
- Optional Passcode Gate Modal: If passcode-protected, displays Agency logo + centered 6-character monospace passcode input (auto-advance focus boxes) on a clean #FAFAFA canvas.
- Subtle PLG Footer: Centered 12px muted hairline footer: [Triad Mark] 24/7 Conversion & Consent Monitoring by SignalGuard (links directly to signalguard.dev with UTM attribution).

## 5. Core Component Library Specifications


| Component | Visual Anatomy & Variants | Behavioral / FSD Contract |
| --- | --- | --- |
| StatusPill | 24px height, 6px radius, 1px tinted border, 11px uppercase semibold text + distinct geometric leading icon (6px circle for Healthy, triangle for Warning, octagon/slash for Critical, shield for WAF, spark for Healed). | Never communicates state via color alone (WCAG 2.2 AA). Supports exact FSD states: HEALTHY, LEAK, MISSING, DUPLICATE, WAF BLOCKED, OOS, HEALED. |
| HealthScoreGauge | Minimal 88px Bauhaus segmented arc (stroke-width: 6px, square linecaps) wrapping centered JetBrains Mono score numeral (0–100). | Arc stroke maps strictly to FSD bands: 90–100 Emerald, 60–89 Amber, 0–59 Red. Animates once smoothly on mount (450ms). |
| ConsentCodeBadge | Inline monospace chip displaying raw parameter (gcs=G111 or gcd=11r1r1r1r5) beside a subtle ? info trigger. | Hover/focus opens a Radix Tooltip breaking down all 4 Consent Mode v2 signals plus the mandatory FSD diagnostic disclaimer. |
| TelemetrySparkbar | 30 adjacent 4px-wide rounded-xs vertical bars (gap: 2px) representing the last 30 calendar days. | Keyboard-focusable per bar; tooltip shows date, total runs, and incident category if non-green. |
| CopyTicketButton | Primary high-contrast button (#09090B bg, #FFFFFF text) with clipboard icon. | On click, copies full FSD Markdown template, morphs icon to checkmark with label Copied for Jira / Slack for 2,000ms, and fires PostHog fix_ticket_copied. |
| DomainQuotaMeter | Compact 6px linear progress bar inside workspace sidebar footer (7 / 10 Domains). | Neutral ink below 80%; transitions to amber at 90%+; clicking opens inline Paddle tier comparison drawer. |


## 6. Interaction Design & Motion Choreography

Motion inside SignalGuard communicates mechanical precision and live responsiveness—never decorative bounce. Implement all transitions with Framer Motion using a disciplined cubic-bezier curve ([0.16, 1, 0.3, 1] — fast snap, crisp settle).


| Interaction | Choreography Spec | Duration |
| --- | --- | --- |
| SSE Audit Phase Progression | Active phase indicator pulses gently (opacity: 0.4 → 1.0, 1.4s linear loop); completed row translates y: 4px → 0 and locks with crisp checkmark scale (0.85 → 1.0). | 220ms |
| Audit Report Reveal | Once SSE emits result, 3-State Matrix columns stagger in sequentially (0ms, 60ms, 120ms delay) with subtle 8px vertical rise—reinforcing the left-to-right consent narrative. | 320ms |
| Technical Evidence Drawer | Radix Collapsible height transition paired with chevron 90deg rotation; keeps surrounding table rows visually stable. | 180ms |
| Copy-to-Clipboard Morph | Crossfade between Copy icon and Check icon (scale: 0.9 → 1.0) with zero layout shift (fixed button min-width). | 150ms |
| Reduced Motion Policy | Respect @media (prefers-reduced-motion: reduce) globally: replace all vertical translations and ring animations with instant 100ms opacity fades. | 100ms |


## 7. Edge-Case, Empty & Exception UX Matrix

Every FSD edge case (EC-01 through EC-08) is designed as an explicit, actionable first-class UI state so users never encounter confusing generic errors:


| Scenario (FSD Ref) | Visual Treatment | Required User Action / Escape Hatch |
| --- | --- | --- |
| WAF / Turnstile Blocked (EC-01) | Amber shield card inside run view—never styled as a red tracking failure. Displays detected WAF signature (e.g., Cloudflare Turnstile). | Inline 2-step whitelisting card with 1-click copy for X-SignalGuard-Monitor: <secret> header + Re-Test Connection button. |
| No CMP Banner Detected (EC-02) | Column 1 (PRE-CONSENT) renders full results; Columns 2 & 3 display calm muted hairline placeholders (NO CMP DETECTED) with -10 warning badge only if ad pixels fired. | Contextual explainer noting EU GDPR risk if serving European traffic without consent gating. |
| Out-of-Stock Test SKU (EC-04) | Soft amber notice on the affected journey row (Paused: Test SKU Sold Out) without marking the domain's Health Score red. | Inline input to paste a replacement in-stock product URL and immediately re-calibrate Step 1. |
| Selector Auto-Healed (FS-03.2) | Subtle blue HEALED pill inside run timeline ("Add-to-Cart button selector updated automatically after site edit"). Zero scary red chrome. | Expandable diff showing old vs. healed CSS selector with Revert option. |
| Expired 7-Day Free Audit (FS-07.1) | Clean centered HTTP 410 card showing target domain name and expiry notice ("Free public audits expire after 7 days"). | Single primary CTA pre-filled with the exact hostname: Run Fresh 20-Second Scan Now →. |
| Paddle past_due or Downgrade Soft Lock (FS-08.2) | Persistent compact amber top bar showing exact 72-hour grace countdown (Update Payment Method → Paddle portal). Excess downgraded domains show Paused (Plan Limit) lock icon with historical logs 100% browsable. | Toggle button letting the owner pick which active domains stay monitored within their new tier limit. |
| First-Time Empty Workspace | Centered minimalist onboarding checklist (1. Add Domain → 2. Calibrate 1 Funnel → 3. Connect Slack) pre-seeded with the user's free audit URL if they converted from /audit/{slug}. | Zero dead ends: 1 click jumps directly into pre-filled Dry-Run Calibration. |


## 8. Accessibility, Responsiveness & Engineering Handoff Standards


### 8.1 Accessibility (WCAG 2.2 AA Mandatory Floor)

- Color Independence: Every red/amber/green indicator pairs hue with both an explicit uppercase text label (LEAK, WARNING, HEALTHY) and a distinct geometric glyph, passing deuteranopia and protanopia contrast verification (4.5:1 minimum text contrast on all tinted badge backgrounds).
- Live Region Announcements: The 20-second SSE scanner wrapper uses aria-live="polite" and aria-atomic="false" so screen readers announce each phase completion without interrupting user navigation.
- Full Keyboard Operability: All Radix dialogs, tooltips (ConsentCodeBadge), payload drawers, and TelemetrySparkbar days support standard Tab, Enter, Space, and Escape navigation with visible 2px #09090B focus rings (focus-visible).

### 8.2 Responsive Breakpoint Strategy

- Desktop (1280px+ — Primary Workspace Target): Full 3-column Consent Matrix, split-pane Journey Calibration Canvas, and multi-column Fleet Table.
- Tablet (768px–1279px): Left rail collapses into an icon-only 64px bar; Journey Builder stacks vertically (Steps top, Live Preview bottom).
- Mobile (375px–767px — Critical for Slack Alert Deep-Links & Agency Prospects):  Public Audit Report (/audit/{slug}) converts the 3-State Matrix into crisp Segmented Tabs (Pre-Consent | Reject | Accept) with red dot counters on any leaking tab so executives reading on a phone see failures immediately without endless scrolling.  Incident Detail page places the Copy Developer Ticket button in a sticky bottom action bar for immediate one-thumb sharing into Slack or WhatsApp.
Mobile (375px–767px — Critical for Slack Alert Deep-Links & Agency Prospects):

- Public Audit Report (/audit/{slug}) converts the 3-State Matrix into crisp Segmented Tabs (Pre-Consent | Reject | Accept) with red dot counters on any leaking tab so executives reading on a phone see failures immediately without endless scrolling.
- Incident Detail page places the Copy Developer Ticket button in a sticky bottom action bar for immediate one-thumb sharing into Slack or WhatsApp.

### 8.3 Design-to-Engineering Delivery Checklist (4-Week Alignment)

- Week 1 Foundation: Ship shared @/components/ui primitives (Radix + Tailwind tokens above), StatusPill, HealthScoreGauge, and ConsentCodeBadge in Storybook/dev sandbox before wiring live Playwright streams.
- Week 2 PLG Core: Build Screen 1 (Homepage + SSE Rail) and Screen 2 (3-State Audit Report + Mobile Segmented Tabs) pixel-complete—these two views directly govern viral share rates and paid conversion.
- Week 3 Operations Core: Build Screen 4 (Split-Pane Calibration Canvas) and Screen 5 (Incident Triage + Diff Viewer).
- Week 4 Agency Polish: Build Screen 3 (Fleet Table + 30-Day Sparkbars), Screen 6 (Branded Client Status Page + Passcode Gate), and clean HTML email templates for Instant Alerts and the Monday Morning Digest mirroring the exact monochrome + status-dot design language.
