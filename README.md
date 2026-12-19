# SignalGuard

Zero-install synthetic monitor for conversion tags, ad pixels and privacy consent, built for performance-marketing agencies and DTC e-commerce brands.

SignalGuard loads a site in clean headless browser sessions under three consent states (**Pre-Consent**, **Reject All**, **Accept All**). It intercepts GA4, Google Ads, Meta Pixel and TikTok Pixel traffic, decodes Google Consent Mode v2 (`gcs` / `gcd`), and flags pre-consent leaks, broken conversion events and missing parameters. It scores each site 0–100 and uses AI to turn payload diffs into copy-paste fix tickets.

## Repository layout

```
apps/web/            Next.js 15 App Router: PLG homepage scanner, shareable /audit/[slug] reports,
                     agency /status pages, API routes (public audits, worker callback, Paddle, deploy triggers)
packages/core/       Shared engine: telemetry parsers, Consent Mode v2 decoder, PII scrubber,
                     SSRF guard, health scoring, baseline assertion diffing (+ Vitest suite)
workers/auditor/     Cloudflare Worker: 3-state Playwright auditor, top-25 CMP registry, SSE stream,
                     queue consumer for scheduled journeys with AI selector self-healing
scripts/cli-audit.ts Local live auditor for validation runs (writes an HTML report)
supabase/migrations/ Postgres schema with multi-tenant RLS
docs/                Market research, PRD, FSD, design system, TSD and API spec
```

## Quick start

```bash
pnpm install
pnpm test                          # core unit tests (Vitest)
pnpm typecheck                     # all packages
npx playwright install chromium
pnpm audit:live https://example-store.com   # run a live 3-state audit locally
```

Web app:

```bash
cp apps/web/.env.example apps/web/.env.local   # fill in Supabase, worker and Paddle values
pnpm --filter @signalguard/web dev
```

## Deployment order

1. **Supabase**
   - Apply the migrations in order, `0001` to `0008` in `supabase/migrations/`. Migration `0002` needs the `pg_cron` and `pg_net` extensions. Migration `0007` adds team invites and seat limits, the daily health function behind the 30-day trends, and the public `brand-logos` Storage bucket (512 KB, PNG/JPEG/WebP) that only server code writes to. Migration `0008` replaces fixed roles with permission-based roles (see **Teams and roles**), moves `pg_net` into the `extensions` schema, and adds `apply_plan_entitlements()`, which the Paddle webhook calls to pause and resume monitoring when the plan changes.
   - Before applying `0002`, add two Vault secrets: `sg_app_url` (for example `https://signalguard.dev`) and `sg_cron_secret` (the same value as `CRON_SECRET` in Vercel).
   - Set the Site URL to the app URL and add `<app-url>/auth/callback` to the allowed redirect URLs.
   - **Google sign-in:** create an OAuth client (Web application) in Google Cloud Console with the redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then turn on Authentication → Providers → Google with its client ID and secret. The sign-in page reads Supabase's public settings and only shows **Continue with Google** while the provider is on.
   - **Branded sign-in emails:** see **Sign-in emails** below. Supabase's built-in mailer only sends a few emails an hour, and only to your own team.
2. **Cloudflare** (`workers/auditor`)
   - Create the R2 bucket `signalguard-artifacts`, with a lifecycle rule that deletes objects after 180 days.
   - Create the queues `sg-journey-runs`, `sg-retry-confirm` and `sg-journey-dlq`.
   - Set the Worker secrets `STREAM_TOKEN_SECRET`, `INTERNAL_CALLBACK_SECRET` and `LLM_API_KEY` (plus `LLM_PROVIDER`, see **AI provider** below), then run `pnpm worker:deploy`. `wrangler.toml` sets `keep_names = false`; keep it, because esbuild's name helpers break code that runs inside the browser page.
   - Create an API token with **Queues: Edit** permission, so Vercel can enqueue scheduled runs.
3. **Vercel** (`apps/web`): set every variable in `apps/web/.env.example`, including `AUDITOR_WORKER_URL` (the deployed Worker URL, used for signed calibration and site-scan calls), `INTERNAL_CALLBACK_SECRET` (same value as the Worker's), `CRON_SECRET`, `CF_ACCOUNT_ID`, `CF_JOURNEY_QUEUE_ID`, `CF_QUEUES_API_TOKEN` and `DATA_ENCRYPTION_KEY`. Then deploy.
   - **Email:** `RESEND_API_KEY` and `EMAIL_FROM` (an address on a domain verified in Resend). Without them, alerts and digests go to Slack only, and Settings says so. `SEND_EMAIL_HOOK_SECRET` turns on branded sign-in emails (see **Sign-in emails**).
   - **Legal pages:** `NEXT_PUBLIC_LEGAL_ENTITY` (the business name shown on Terms, Privacy and Refunds) and `NEXT_PUBLIC_SUPPORT_EMAIL`.
4. **Paddle**: create monthly prices for Site ($39), Agency ($99) and Scale ($199) and annual prices at ten times monthly ($390, $990, $1,990), point the webhook to `/api/v1/webhooks/paddle`, and set the default payment link to `<app-url>/dashboard/billing`.
   - Put the six checkout prices in `NEXT_PUBLIC_PADDLE_PRICE_*` and `NEXT_PUBLIC_PADDLE_PRICE_*_ANNUAL`, and list both of a plan's prices, comma-separated, in its `PADDLE_PRICE_IDS_*`.
   - Add a server-side `PADDLE_API_KEY`. It lets **Manage subscription** open Paddle's customer portal and lets subscribers switch plan or billing period in place (Paddle prorates the difference). Without it, subscribers see that plan changes aren't available, and never a second checkout. `NEXT_PUBLIC_PADDLE_ENV=sandbox` makes it use the sandbox API.

## Sign-in emails

Supabase Auth handles sign-in; SignalGuard writes and sends the emails. Supabase's **Send Email** hook calls `/api/v1/auth/send-email` (Standard Webhooks signature, checked with `SEND_EMAIL_HOOK_SECRET`), and the app renders the email in the SignalGuard layout and sends it through Resend. Every email has a plain-text part, and Resend's idempotency key stops a retried hook from sending twice.

- **Links** go to `/auth/confirm`, which only shows a **Continue** button; the button posts to `/auth/verify`, which uses the one-time token. Email security scanners that open every link therefore can't use up a sign-in link before the person clicks.
- **Codes:** sign-in and sign-up emails also carry the one-time code, which can be typed on the sign-in page instead of opening the link (useful when the email is read on another device).
- **Covered:** sign-in, sign-up confirmation, invite, account recovery, email change (both addresses when Secure Email Change is on), reauthentication codes and security notices.

To turn it on, in this order (sign-in emails stop if the hook is on before Resend works):

1. Verify the sending domain in Resend, then set `RESEND_API_KEY` and `EMAIL_FROM` in Vercel.
2. In Supabase → Authentication → Hooks, add a **Send Email** hook of type HTTPS with the URL `<app-url>/api/v1/auth/send-email`, and generate a secret.
3. Put that secret (`v1,whsec_…`) in Vercel as `SEND_EMAIL_HOOK_SECRET` and redeploy.
4. Turn the hook on and send yourself a sign-in link.

## Teams and roles

People with the **Invite people** permission invite from **Team**. Each invite is a single-use link that lasts 7 days and only works for the invited email address; it is also emailed when Resend is configured.

Access is permission-based: a role is a named set of permissions, and every action in the app checks one.

| Area | Permissions |
| --- | --- |
| Monitoring | Add and configure domains · Delete domains · Build and edit journeys · Run journeys and audits · Handle incidents |
| Clients | Publish client status pages |
| Workspace | Edit workspace settings · Manage alerts · Manage billing |
| Team | Invite people · Manage members · Manage roles |

The owner has every permission and is the only person who can transfer ownership. Built-in roles:

| Role | Permissions |
| --- | --- |
| Admin | Everything except billing |
| Member | Domains (not deleting them), journeys, running audits, incidents and status pages |
| Viewer | None: sees every domain, run, incident and report, and gets alerts |

On Agency and Scale, people with **Manage roles** create custom roles under **Team → Roles & permissions**, from scratch or by duplicating a built-in role. Nobody can create, edit or assign a role, or invite someone with one, that has a permission they don't have themselves. Deleting a role moves its people and open invites to a role you pick. Row-level security in the database enforces the same permissions, so the API can't be used to get around the interface.

Seats (members plus open invites) are 1 on Free and Site, 5 on Agency and 15 on Scale, enforced in the database. After a downgrade nobody is removed, but no one new can join until the team is within the limit.

## AI provider

The AI steps (turning plain-English journey steps into selectors, self-healing broken selectors, and writing incident tickets) use any OpenAI-compatible API. Set these on both the Worker and Vercel:

| `LLM_PROVIDER` | Default model | Notes |
| --- | --- | --- |
| `groq` | `openai/gpt-oss-120b` | Free tier, fast. Recommended for testing. Key from console.groq.com. |
| `openrouter` | `meta-llama/llama-3.3-70b-instruct:free` | Free models change often; override with `LLM_MODEL`. |
| `openai` (default) | `gpt-6.1-terra` | Uses strict JSON schemas. `OPENAI_API_KEY` also works. |

`LLM_API_KEY` holds the key; `LLM_MODEL` and `LLM_BASE_URL` are optional overrides. With no key set, incidents fall back to a rule-based ticket and selector self-healing is skipped.

## Background jobs

| Job | Schedule (UTC) | What it does |
| --- | --- | --- |
| `sg-dispatch-journeys` | every 15 min | `claim_due_journeys()` claims due journeys on paid plans, and `/api/v1/internal/cron/dispatch` pushes them to the `sg-journey-runs` queue. If a push fails, the runs are released and retried at the next sweep. |
| `sg-monday-digest` | hourly at :02 | `/api/v1/internal/cron/digest` sends a Slack and email digest to each workspace whose local time is Monday 08:00. |
| `sg-past-due-pause` | hourly at :10 | Pauses workspaces that are still `past_due` after 72 hours. |
| `sg-expire-stuck-runs` | hourly at :20 | Marks runs still queued or running after 3 hours as errors (no browser picked them up) and releases any parent waiting on them. |
| `sg-retention-purge` | daily at 03:30 | Deletes free audits after 7 days, Site-plan runs after 90 days and Agency/Scale runs after 180 days, plus stale rate-limit and Paddle rows. |
| `sg-purge-stale-invites` | daily at 03:40 | Deletes team invites that were accepted, revoked or expired more than 30 days ago. |
| CMP canary (GitHub Actions) | Sundays 04:00 | Checks the cookie-banner selectors against the CMP vendors' own sites. The job fails on real selector drift. |

## Store benchmark

`scripts/journey-bench.ts` runs the real scan and calibration engine in a local browser against the public stores in `scripts/journey-bench-stores.json` (45 stores on Shopify, Salesforce Commerce Cloud, WooCommerce, Magento, Shopware, BigCommerce, OpenCart and custom platforms, in 13 countries). For each store it scans the site, takes the suggested checkout plan and calibrates it up to the first checkout page, never further. Lead forms are only filled in, never submitted.

```bash
pnpm tsx scripts/journey-bench.ts --concurrency 3          # every store
pnpm tsx scripts/journey-bench.ts --only khaadi,allbirds    # a few stores
```

Results go to `bench-results/<timestamp>.json` (git-ignored) with a one-line summary per store. Run it before changing product discovery, the planner or the built-in checkout steps, and compare the "reached checkout" count with the last run.

## Status

Release 1.1 (launch-ready) is done. Monitoring closes the loop: a failing run is re-checked after 60 seconds, a confirmed failure opens an incident with an AI fix ticket and alerts Slack and email, and the next passing run resolves it. Customers can run a journey on demand, read every run in plain English, edit or delete journeys, send test alerts, manage their subscription in Paddle's portal and allowlist SignalGuard behind bot protection. Terms, Privacy and Refund pages, a getting-started checklist and branded 404/error pages are in place.

Release 1.2 (agency) is done: team invites with roles and per-plan seats; the agency's logo on client status pages and the Monday digest; a 30-day health trend on every domain, journey and status page; and annual billing, with in-place plan changes for subscribers.

Release 1.3 (growth) is done: permission-based roles with custom roles; a full-screen dashboard; monitoring that resumes after a re-upgrade; the Supabase advisor findings fixed; a help center at `/help` and a changelog; saving a free report to a workspace; "Leaks for EU visitors" labels for stores outside the EU; cookieless product analytics; and branded sign-in emails through Resend with Google sign-in, both switched on from your accounts (see "Sign-in emails" and deployment step 1). The back office will be planned separately. See [docs/PRODUCT-PLAN.md](docs/PRODUCT-PLAN.md) for the plan and [docs/ROADMAP.md](docs/ROADMAP.md) for the build history.

Release 1.4 (journeys on any store) is done: Scan site & plan reads a store's catalog API, sitemaps or Google Shopping feed to find an in-stock product on any platform, and the built-in checkout steps (cookie banner, size picker, Add to cart, cart, checkout) work across platforms and languages, stopping on the first checkout page. Popups are closed between steps, sign-in gates end a journey, and bot checks are reported with how to let SignalGuard through. When the scan can't plan a checkout, the journey builder lists the product pages it read and offers recovery options. Progress is measured with the store benchmark above.
