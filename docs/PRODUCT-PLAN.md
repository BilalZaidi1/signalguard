# SignalGuard product plan

_Gap audit and release plan, December 2026. Owner: product. This file is the source of truth for what ships next; `ROADMAP.md` keeps the build history._

## Where the product stands

The acquisition half of the product works end to end: the marketing site, free 3-state audits, shareable reports, the four SEO tool pages, sign-in, workspaces, in-app audits, the journey builder with site scan and AI planning, calibration, billing checkout and client status pages.

The **paid half did not close the loop**. A customer could pay, build a journey and have it run on schedule, but:

- a failing run never became an incident and never sent an alert (the worker's callback saved the run and stopped);
- the 60-second confirmation retry wrote to a run that did not exist, so confirmed failures were lost;
- deploy webhooks created runs that were never sent to a browser;
- there was no way to see a journey, run it on demand, read a run's results, edit or delete it;
- alert emails could not be delivered (no Resend key, unverified sender domain), and there was no way to test alerts;
- customers could not manage or cancel a subscription;
- there were no Terms, Privacy or Refund pages, which Paddle requires before approving live payments.

Monitoring that does not alert is the product's core promise broken, so Release 1.1 fixes the loop before anything new is added.

## Gap audit

Priority: **P0** blocks taking money from real customers, **P1** hurts activation or retention, **P2** grows revenue or reach.

| Area | Gap | Why it matters | Priority | Release |
| --- | --- | --- | --- | --- |
| Core loop | Worker results never open incidents, alert or resolve | The product's promise; churn in month 1 | P0 | 1.1 ✅ |
| Core loop | Confirmation retry run row never created | Every confirmed failure is dropped | P0 | 1.1 ✅ |
| Core loop | Deploy webhook never enqueues runs | Agency/Scale feature silently does nothing | P0 | 1.1 ✅ |
| Core loop | Alert links point to `/incidents/…` (404) | Every alert click lands on a 404 | P0 | 1.1 ✅ |
| Core loop | No journey page, Run now, run detail, edit, delete | Customers can't verify a fix or trust a result | P0 | 1.1 ✅ |
| Alerts | No test alert; email sender not configurable | Customers can't confirm alerts reach them | P0 | 1.1 ✅ |
| Alerts | Email alerts on/off per workspace | Slack-only teams get unwanted email | P1 | 1.1 ✅ |
| Billing | No customer portal (update card, cancel, invoices) | Required by Paddle and consumer law | P0 | 1.1 ✅ |
| Trust | No Terms, Privacy, Refund pages | Paddle live approval blocker | P0 | 1.1 ✅ |
| Reliability | No WAF allowlisting UI (custom UA / secret header) | Bot protection = false "blocked" runs | P1 | 1.1 ✅ |
| Polish | No 404 / error pages | Broken links look like a broken product | P1 | 1.1 ✅ |
| Reliability | Runs no browser picks up stay "queued" forever | Blocks Run now and confirmation; looks broken | P1 | 1.1 ✅ |
| Activation | No getting-started checklist | Signup → first live journey is the key metric | P1 | 1.1 ✅ |
| Activation | Audited domain not carried into signup | PRD Flow B; removes a step at the moment of intent | P1 | 1.1 ✅ |
| Team | No invites or roles beyond owner | Agencies share workspaces; seat expansion | P1 | 1.2 ✅ |
| Agency | Agency logo on status pages and digest | PRD FR-6.2; agency resale value | P2 | 1.2 ✅ |
| Agency | Health trend (30-day) per domain | Proves value in client reviews | P2 | 1.2 ✅ |
| Billing | Annual plans (2 months free) | Cash up front, lower churn | P2 | 1.2 ✅ |
| Billing | Subscribers could open a second checkout to change plan | Double billing | P0 | 1.2 ✅ |
| Billing | Webhook mapped unknown prices to Free, and reset past-due on any update | A config slip downgrades payers; dunning clock restarts | P0 | 1.2 ✅ |
| Billing | Upgrading again doesn't re-activate journeys a downgrade paused | Monitoring stays off until turned back on by hand | P2 | 1.3 ✅ |
| Team | Fixed owner/admin/member roles | Agencies need client-lead and read-only roles | P1 | 1.3 ✅ |
| Security | Supabase advisor: role helpers callable by any user, `pg_net` in `public`, tables with no policies | Smaller attack surface; a clean advisor report | P2 | 1.3 ✅ |
| UI | Dashboard drawn as a framed demo with margins around it | Wastes screen space and reads as a mockup | P2 | 1.3 ✅ |
| Billing | 7-day trial on Site and Agency | Lets buyers see a live journey before paying | P2 | Decision |
| Growth | Product analytics (PRD §11 funnel) | Can't improve what isn't measured | P2 | 1.3 ✅ |
| Growth | Help center: allowlisting, findings, Consent Mode codes | Fewer support emails, SEO | P2 | 1.3 ✅ |
| Growth | "Claim this report" into a workspace | PRD FR-6.1 permanent links | P2 | 1.3 ✅ |
| Reports | Region label on scores for non-EU stores | Avoids alarming non-EU merchants | P2 | 1.3 ✅ |
| Ops | CMP canary from an EU egress | 10 of 12 banner vendors unchecked | P2 | 1.4 (needs Workers Paid) |
| Reports | "Browser region" (EU/UK/US) was a label only; browsers run wherever Cloudflare places them | Banners shown only to EU visitors can be missed; the UI implied a location it didn't have | P1 | 1.3 ✅ setting removed; region-pinned browsing is a decision |
| Email | Auth emails (sign-in, sign-up, email change) went through Supabase's own mailer | A few emails an hour, only to the team; unbranded | P0 | 1.3 ✅ code; live once a domain is verified |

## Release 1.1: launch-ready (shipped)

1. **Monitoring closes the loop.** Callback creates the confirmation-retry run, runs the incident lifecycle (open → AI fix ticket → Slack + email → resolve on the next pass), keeps healed selectors, and only updates domain health on confirmed results. Deploy webhooks use the same Cloudflare Queue as scheduled runs.
2. **Journey page.** Steps, locked checks, schedule and region (editable), pause/resume, delete, last 20 runs, and **Run now** (rate-limited).
3. **Run page.** Status in plain English, failed checks, tracking events captured at each step, healed selectors, console errors, and next steps for blocked or out-of-stock runs.
4. **Alerts.** Email alerts toggle, **Send test alert** to Slack and email, a warning when email delivery isn't configured, `EMAIL_FROM` setting.
5. **Billing self-service.** "Manage subscription" opens Paddle's customer portal (payment method, invoices, cancel).
6. **WAF allowlisting.** Per-domain custom User-Agent and secret header with copy-ready Cloudflare and Shopify instructions.
7. **Trust and polish.** Terms, Privacy and Refund pages; links in the footer, sign-in and checkout; 404 and error pages. Runs stuck for 3 hours expire with a clear explanation.
8. **Activation.** Getting-started checklist on the Fleet overview; "Monitor this domain" on a report carries the domain through sign-up into the Add domain field.

Success measures: alert delivered within 3 minutes of a confirmed failure; signup → first live journey within 24 hours for 60% of paying workspaces (PRD target).

## Release 1.2: agency (shipped)

1. **Teams.** Owners and admins invite by link (emailed too when Resend is set up). Links are single-use, last 7 days and only work for the invited address. Roles are owner, admin and member; owners can transfer ownership, anyone but the owner can leave. Seats: 1 on Site, 5 on Agency, 15 on Scale, enforced in the database. Pending invites show on onboarding and as a banner for people who already have a workspace.
2. **Permissions in the database.** Members can't rename the workspace, delete domains, change alerts or the logo, or see invites; admins can do everything but billing. Billing columns stay service-role only.
3. **Agency logo.** PNG, JPEG or WebP up to 512 KB, checked by its bytes (SVG refused), stored in a public bucket only server code writes to. Shown on client status pages, the passcode screen, and the Monday digest (email and Slack) on Agency and Scale.
4. **30-day trend.** One bar per UTC day on each domain, journey and client status page, coloured by the day's worst confirmed result, with a legend, tooltips, keyboard focus and a daily breakdown table.
5. **Annual billing.** Monthly/Annual switch on the homepage pricing and the billing page ($390, $990, $1,990 a year). Subscribers switch plan or period in place through Paddle with proration, with warnings before a downgrade pauses domains or turns off status pages; they never get a second checkout. The webhook stores the billing period, keeps the past-due clock running during dunning, and refuses unknown prices with a 503 so Paddle retries instead of downgrading anyone.

## Release 1.3: growth (shipped 17 December 2026)

Shipped:

1. **Permission-based roles.** Twelve permissions in four groups (monitoring, clients, workspace, team). Built-in Admin, Member and Viewer roles, plus custom roles on Agency and Scale (up to 20 per workspace). Nobody can grant, assign or invite with more access than their own. Row-level security checks the same permissions, and the old role helper functions are no longer callable from the browser.
2. **Plan changes pause and resume monitoring.** `apply_plan_entitlements()` runs on every plan change: a downgrade pauses the newest domains and journeys over the limit and turns status pages off below Agency; an upgrade resumes what the plan paused, oldest first. Journeys someone paused by hand stay paused.
3. **Advisor fixes.** `pg_net` moved to `extensions`; invites, rate limits and Paddle events have explicit server-only policies; `TRUNCATE` revoked from browser roles.
4. **Full-screen dashboard.** The sidebar runs the full height of the window and the content fills the rest, with no frame or outer margins.

5. **Branded sign-in emails through Resend.** A Supabase Send Email hook (`/api/v1/auth/send-email`, Standard Webhooks signature) renders SignalGuard-branded sign-in, sign-up, invite, recovery, email-change and reauthentication emails and sends them through Resend, with an idempotency key per hook call. Links go to `/auth/confirm`, which asks for a click before using the token, so email scanners can't spend it. Emails also carry the 6-digit code, and the login page accepts it. **Turned off until** a sending domain is verified in Resend and the hook is enabled in Supabase (README, "Sign-in emails").
6. **Google sign-in.** The login page shows the Google button only when the Google provider is on in Supabase, so it never leads to an error. Turning it on needs a Google OAuth client (README, step 1).
7. **Product analytics.** Six server-side events in `public.product_events` (`public_audit_completed`, `report_claimed`, `workspace_created`, `domain_added`, `journey_baseline_locked`, `paddle_checkout_completed`), linked to workspaces, never to people, no cookies, kept 400 days. `private.product_funnel_weekly` gives the weekly funnel for the future back office.
8. **Help center and changelog.** Ten articles at `/help`, each checked against the code it describes, and `/changelog`. Linked from the header, footer, sitemap and the dashboard sidebar (opens in a new tab).
9. **Save a free report to a workspace.** Signed-in users open a free report and save it; it then follows the plan's retention instead of expiring after 7 days, and is matched to a monitored domain when the host matches.
10. **Region-aware labels.** Stores whose domain or prices point outside the EU get "Leaks for EU visitors" instead of "Critical risk", with the reason shown. Findings and scores are unchanged.
11. **Accuracy fixes found while writing the help center.** The journey "Browser region" setting never changed where the browser runs, so it is removed from the builder, journey settings and run pages; the progress line, the report, the homepage and the tool FAQ no longer claim a location. The Consent Mode decoder now reads the gcd letter `m`. The client status page credit linked to `signalguard.dev`, a domain SignalGuard doesn't own; it now links to the app.

Moved to 1.4:

- **EU-egress CMP canary.** It needs browser minutes the free Cloudflare plan doesn't have. After the Workers Paid upgrade, run it as a weekly Worker cron instead of from GitHub's US runners.
- **Region-pinned browsing.** Cloudflare's browsers can't be pinned to a country. Seeing EU-only banners reliably needs an EU proxy for the browser (a paid service), which is a founder decision.

Not in this release: the back office (admin console). It will be planned separately.

## Decisions for the founder

| Decision | Recommendation | Why |
| --- | --- | --- |
| Own domain for SignalGuard | Buy one (e.g. `signalguard.dev` if free, else a close variant) | Needed for Paddle live approval, a verified Resend sender, Supabase auth email, and brand |
| Email delivery | Verify the new domain in Resend, set `RESEND_API_KEY` and `EMAIL_FROM` in Vercel | Without it, alerts, digests and invites only reach Slack or a copied link |
| Supabase auth email | Enable the Send Email hook (not SMTP) once Resend works, and set `SEND_EMAIL_HOOK_SECRET` | Branded emails with codes; Supabase's built-in mailer only sends to your own team and a few emails an hour |
| Cloudflare Workers Paid ($5/mo) | Upgrade before launch | Free plan allows about 10 browser minutes a day; one busy day stops all audits |
| Paddle | Sandbox `PADDLE_API_KEY` is set. Apply for live once the legal pages are on your domain, then swap in live keys | Live approval needs the legal pages on your own domain |
| Seats | Site 1, Agency 5, Scale 15; sell extra seats later only if agencies ask | The PRD set no seat counts; these follow how agencies split client work |
| Annual price | Ten times monthly ($390, $990, $1,990) | The usual "2 months free" offer: cash up front without a deep discount |
| Legal pages | Set `NEXT_PUBLIC_LEGAL_ENTITY` and `NEXT_PUBLIC_SUPPORT_EMAIL`; review the defaults (14-day refund on a first payment, 30 days' notice of price changes, 14 days' notice of terms changes) with a lawyer | The pages are a sound starting point, not legal advice, and they name your business |
| 7-day trial | Yes, on Site and Agency, card required | Buyers see a live journey before paying; Paddle handles it on the price |
| Analytics | Cookieless, server-side events | A consent product shouldn't set tracking cookies on its own site |
| Google sign-in | Create a Google OAuth client and turn on the Google provider in Supabase | Most agency users have Google Workspace; the button appears once it's on |
| Region-pinned browsing | Decide after launch, once customers ask for EU-only banners | Needs a paid EU proxy for the browser; most banners already show to Cloudflare's browsers |
