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

## Phase 4a: authenticated dashboard (done)
- [x] Supabase Auth: magic link and Google OAuth, the `/auth/callback` route, a session-refresh middleware, and workspace onboarding.
- [x] Migration `0003`: column-level grants so users can't change their own plan, billing, tokens or secrets. Plus database-enforced domain and journey limits per plan, and a journey/domain workspace check.
- [x] Fleet overview, domain detail (journeys, recent runs, open incidents), and the incident list and detail views (AI ticket, before/after payload diff, mute/resolve/reopen).
- [x] Settings (workspace, digest time zone and hour, encrypted Slack webhook), deploy-webhook tokens, client status pages with a passcode, and Paddle checkout.
- [x] Verified end to end in a browser against Postgres 16 + PostgREST with RLS, using a local stand-in for Supabase.

## Phase 4b: journey builder (done)
- [x] Worker endpoint `POST /v1/calibrate` (HMAC-signed by the web app): runs plain-English steps (max 6) with AI-compiled selectors in a real browser and reports the tracking events each step fired, plus any pre-consent hits on page load.
- [x] Web route `/api/v1/journeys/calibrate`: auth, plan and domain checks, start URL must be on the domain, 20 calibrations per workspace per hour. It returns suggested baseline checks.
- [x] Split-pane builder at `/dashboard/domains/[id]/journeys/new`: steps with Shopify and lead-form templates, schedule, region, calibration canvas, and a checklist of checks to lock in before saving.
- [x] Fixed a production bug: esbuild's `keepNames` injected `__name` calls into `page.evaluate` callbacks, which would have thrown in the browser. Fixed with `keep_names = false` and an init-script shim.
- [x] Verified end to end in a browser against the local Supabase stand-in and a signed stand-in worker running the real calibrator.
- [ ] Not yet verified: the real OpenAI selector call and the deployed Cloudflare Worker.

## Phase 5: launch (in progress)
- Deployed: Supabase, Cloudflare Worker with R2 and Queues, Vercel and the Paddle sandbox (16 December 2026).
- Releases 1.1, 1.2 and 1.3 shipped on 16–17 December 2026; see [PRODUCT-PLAN.md](PRODUCT-PLAN.md) and `/changelog`.
- Funnel: cookieless server-side events in `product_events` replace the PostHog plan, so SignalGuard's own site needs no consent banner.
- Before launch: own domain, verified Resend sender, Send Email hook, Cloudflare Workers Paid, Paddle live approval.
- Launch posts on Product Hunt, Indie Hackers and relevant subreddits.
