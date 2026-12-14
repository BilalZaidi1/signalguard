# SignalGuard roadmap

The order follows Gemini's own advice: get organic traffic and validate demand first, then build what paying customers need.

Each phase is sized to fit one working session and ends with a green build pushed to `main`.

## Phase 0: done
- Core engine, 3-state auditor, PLG scanner, shareable reports, billing webhooks, agency status pages, Supabase schema (sprints 1–4).
- 10 unit tests passing, all packages typecheck, web app builds.

## Phase 1: acquisition and safety net (done)
- [x] Programmatic SEO tool pages: `/tools/ga4-consent-mode-v2-checker`, `/tools/meta-pixel-leak-scanner`, `/tools/shopify-tag-health-test`, `/tools/cookiebot-breakage-auditor`. Each page has the live scanner, an explainer, an FAQ with JSON-LD, and cross-links.
- [x] `sitemap.xml` and `robots.txt`.
- [x] GitHub Actions CI: install, unit tests, typecheck, web build on every push and PR.

## Phase 2: validation (you, about 48 hours, no code)
- Run `pnpm audit:live <url>` against 25 Shopify/DTC stores.
- Post the free-audit offer in r/PPC, r/GoogleTagManager and r/GoogleAnalytics.
- Go / no-go: leaks found on at least 40% of sites, plus 3 agency or 5 store pre-commitments.

## Phase 3: paid retention backend (done)
- [x] Migration `0002`: `claim_due_journeys()` with `SKIP LOCKED`, `release_unsent_runs()`, 72-hour `past_due` pause, 7/90/180-day retention purge, digest stats and `pg_cron` schedules. Settings come from Vault.
- [x] `/api/v1/internal/cron/dispatch` pushes jobs to the Cloudflare Queue, with release on failure.
- [x] `/api/v1/internal/cron/digest` sends the Monday 08:00 local-time Slack and email digest, with a 6-day resend guard.
- [x] Shared `computeNextRunAt` and `isDigestDue` in core, with tests.
- [x] Weekly CMP selector canary (GitHub Actions). First run: OneTrust and CookieYes passed, 10 were skipped because US runners don't see EU-only banners.
- [ ] Follow-up: run the canary from an EU egress (the Cloudflare Browser Run EU region, or an EU proxy) so all 12 vendors are checked.

## Phase 4: authenticated dashboard
- Supabase Auth: Google OAuth and magic link, plus workspace bootstrap.
- Agency fleet overview: domains, health score, last run, open incidents.
- Journey builder and calibration canvas: plain-English steps, AI-compiled selectors, baseline lock.
- Incident detail: before/after JSON payload diff and the AI fix ticket.
- Settings: Slack/email alerts, deploy-webhook tokens, status-page passcode, Paddle checkout.

## Phase 5: launch
- Deploy in order: Supabase → Cloudflare Worker, R2 and Queues → Vercel → Paddle.
- PostHog funnel: audit → signup → paid.
- Launch posts on Product Hunt, Indie Hackers and relevant subreddits.
