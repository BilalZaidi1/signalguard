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

1. **Supabase**: apply `supabase/migrations/0001_signalguard_init.sql` and configure Google OAuth / Magic Link.
2. **Cloudflare** (`workers/auditor`): create the R2 bucket `signalguard-artifacts` and the queues `sg-journey-runs`, `sg-retry-confirm` and `sg-journey-dlq`. Set the secrets `STREAM_TOKEN_SECRET`, `INTERNAL_CALLBACK_SECRET` and `OPENAI_API_KEY`, then run `pnpm worker:deploy`.
3. **Vercel** (`apps/web`): set the environment variables, then deploy.
4. **Paddle**: create the Site ($39), Agency ($99) and Scale ($199) prices, then point the webhook to `/api/v1/webhooks/paddle`.

## Status

The backend, PLG scanner, 3-state auditor, billing webhooks, agency status pages and core tests are implemented (sprints 1–4).

Still to build:

- Authenticated dashboard UI: fleet overview, journey builder and calibration canvas, incident diff view.
- `pg_cron` schedules and Monday digest emails.
- Programmatic SEO tool pages.
- CI workflow.
