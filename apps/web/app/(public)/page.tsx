import { Ban, CheckCheck, EyeOff } from "lucide-react";
import { PLAN_LIMITS } from "@signalguard/core";
import { HomepageScanner } from "@/components/audit/HomepageScanner";
import { ArrowUpRight, Hero, Panel, StatTile, ViewAll } from "@/components/dashboard/ui";
import { SiteNav } from "@/components/site/SiteNav";
import { TOOL_PAGES } from "@/lib/tools";

const VENDORS = [
  { name: "Google Analytics 4", detail: "page_view, purchase, Consent Mode v2 gcs/gcd" },
  { name: "Google Ads", detail: "Conversion and remarketing pings" },
  { name: "Meta Pixel", detail: "PageView, AddToCart, Purchase, event_id dedup" },
  { name: "TikTok Pixel", detail: "Pageview, CompletePayment, duplicate fires" },
];

const PLANS = [
  { tier: "site", color: "bg-mustard", blurb: "One store, daily checkout monitoring." },
  { tier: "agency", color: "bg-sky", blurb: "Client fleet, status pages, deploy webhooks." },
  { tier: "scale", color: "bg-violet", blurb: "Large portfolios and frequent schedules." },
] as const;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  const { url } = await searchParams;

  return (
    <div className="min-h-screen pb-12">
      <SiteNav />

      <main className="mx-auto mt-6 max-w-[1240px] px-3 sm:px-6">
        <div className="rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3">
          <div className="rounded-[28px] bg-well p-3 sm:p-4">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="min-w-0 space-y-4">
                <Hero className="sm:py-10" shapesClassName="-top-10 -right-16 h-[230px] w-[300px] xl:block">
                  <p className="inline-flex rounded-full bg-white/15 px-3 py-1 text-[13px] font-medium">Zero-install conversion &amp; consent guard</p>
                  <h1 className="mt-4 max-w-[560px] text-[34px] leading-[1.08] font-semibold tracking-[-0.03em] sm:text-[46px]">
                    Catch broken ad pixels and pre-consent leaks before they burn spend.
                  </h1>
                  <p className="mt-4 max-w-xl text-[16px] text-white/85">
                    Paste any store URL. We test GA4, Google Ads, Meta and TikTok across Pre-Consent, Reject All and Accept All in about 20 seconds.
                  </p>
                  <div className="mt-7 max-w-[720px]">
                    <HomepageScanner initialUrl={url ?? ""} />
                  </div>
                </Hero>

                <div className="grid gap-3 sm:grid-cols-3">
                  <StatTile
                    color="mustard"
                    icon={<EyeOff className="h-[18px] w-[18px]" />}
                    label="Pre-Consent"
                    value="01"
                    pill="0 clicks"
                    caption="Anything firing before the banner is answered is a leak."
                  />
                  <StatTile
                    color="sky"
                    icon={<Ban className="h-[18px] w-[18px]" />}
                    label="Reject All"
                    value="02"
                    pill="Deny"
                    caption="We click Reject and check that ad pixels stay silent."
                  />
                  <StatTile
                    color="violet"
                    icon={<CheckCheck className="h-[18px] w-[18px]" />}
                    label="Accept All"
                    value="03"
                    pill="Allow"
                    caption="Every tag must fire once, with value and currency."
                  />
                </div>

                <Panel title="Free tools" count={`${TOOL_PAGES.length} checkers`} action={<ViewAll href="/tools" />}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {TOOL_PAGES.map((t) => (
                      <a key={t.slug} href={`/tools/${t.slug}`} className="flex items-start justify-between gap-3 rounded-[18px] bg-surface p-4 transition-transform hover:-translate-y-0.5">
                        <div className="min-w-0">
                          <p className="text-[16px] font-semibold">{t.title}</p>
                          <p className="mt-1 line-clamp-2 text-[13px] text-ink-tertiary">{t.metaDescription}</p>
                        </div>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-forest" />
                      </a>
                    ))}
                  </div>
                </Panel>
              </div>

              <aside className="space-y-3 self-start rounded-[var(--radius-tile)] bg-[#f8f8f6] p-3 sm:p-4">
                <div className="rounded-full bg-well p-1 text-center text-[15px] font-medium">
                  <span className="block rounded-full bg-forest py-2 text-white">What every audit checks</span>
                </div>
                <ul className="space-y-2.5">
                  {VENDORS.map((v, i) => (
                    <li key={v.name} className="rounded-[18px] bg-surface p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[15px] font-semibold">{v.name}</p>
                        <span className="text-[12px] text-ink-tertiary tabular-nums">0{i + 1}</span>
                      </div>
                      <p className="mt-0.5 text-[13px] text-ink-tertiary">{v.detail}</p>
                      <div className="mt-3 flex gap-1.5" aria-hidden="true">
                        <span className="h-[6px] flex-1 rounded-full bg-mustard" />
                        <span className="h-[6px] flex-1 rounded-full bg-sky" />
                        <span className="h-[6px] flex-1 rounded-full bg-violet" />
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="px-1 text-[13px] text-ink-secondary">
                  Each vendor is tested in all three consent states. Results come as a shareable 7-day report with a copy-paste fix ticket.
                </p>
              </aside>
            </div>
          </div>
        </div>

        <section id="pricing" className="mt-6 scroll-mt-6 rounded-[32px] bg-frame p-2 sm:p-3">
          <div className="rounded-[28px] bg-well p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3 px-1">
              <div>
                <h2 className="text-[30px] font-semibold tracking-[-0.02em]">Daily checkout monitoring</h2>
                <p className="mt-1 text-[15px] text-ink-secondary">The free audit checks your homepage. Plans replay Add to Cart and Checkout on a schedule and alert you when tracking breaks.</p>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {PLANS.map(({ tier, color, blurb }) => {
                const p = PLAN_LIMITS[tier];
                return (
                  <div key={tier} className="flex flex-col rounded-[var(--radius-tile)] bg-surface p-2">
                    <div className={`rounded-[18px] p-5 text-white ${color}`}>
                      <p className="text-[16px] font-semibold">{p.label}</p>
                      <p className="mt-5 text-[36px] leading-none font-semibold tracking-tight">
                        ${p.priceUsdMonthly}<span className="text-[14px] font-normal text-white/80">/month</span>
                      </p>
                      <p className="mt-2 text-[13px] text-white/85">{blurb}</p>
                    </div>
                    <ul className="mt-4 mb-5 space-y-2 px-3 text-[14px] text-ink-secondary">
                      <li>{p.domains} monitored domain{p.domains === 1 ? "" : "s"}</li>
                      <li>{p.activeJourneys} active checkout journeys</li>
                      <li>Slack and email alerts, Monday digest</li>
                      {p.statusPages && <li>Branded client status pages</li>}
                      {p.deployWebhooks && <li>Re-verify on every deploy</li>}
                    </ul>
                    <a href="/login" className="mx-3 mt-auto mb-3 inline-flex items-center justify-center rounded-full bg-forest px-5 py-2.5 text-[14px] font-medium text-white hover:bg-forest-deep">
                      Start with {p.label}
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
