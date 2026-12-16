import { Ban, CheckCheck, EyeOff } from "lucide-react";
import { PLAN_LIMITS } from "@signalguard/core";
import { HomepageScanner } from "@/components/audit/HomepageScanner";
import { ArrowUpRight, Panel, ViewAll } from "@/components/dashboard/ui";
import { ConsentSimulator } from "@/components/motion/ConsentSimulator";
import { CountUp } from "@/components/motion/CountUp";
import { Hero3D } from "@/components/motion/Hero3D";
import { AnimatedHeadline, FadeUp } from "@/components/motion/HeroIntro";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { TiltCard } from "@/components/motion/TiltCard";
import { SiteNav } from "@/components/site/SiteNav";
import { TOOL_PAGES } from "@/lib/tools";

const STATES = [
  { color: "bg-mustard", icon: EyeOff, label: "Pre-Consent", n: "01", pill: "0 clicks", caption: "Anything firing before the banner is answered is a leak." },
  { color: "bg-sky", icon: Ban, label: "Reject All", n: "02", pill: "Deny", caption: "We click Reject and check that ad pixels stay silent." },
  { color: "bg-violet", icon: CheckCheck, label: "Accept All", n: "03", pill: "Allow", caption: "Every tag must fire once, with value and currency." },
];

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

const frame = "rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  const { url } = await searchParams;

  return (
    <div className="min-h-screen overflow-x-clip pb-12">
      <SiteNav />

      <main className="mx-auto mt-6 max-w-[1240px] space-y-6 px-3 sm:px-6">
        <div className={frame}>
          <div className="space-y-4 rounded-[28px] bg-well p-3 sm:p-4">
            {/* Hero with live 3D scene */}
            <section className="relative overflow-hidden rounded-[var(--radius-tile)] bg-forest text-white">
              <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-sage/25 blur-3xl" aria-hidden="true" />
              <div className="grid items-center lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
                <div className="relative z-10 px-6 py-9 sm:px-10 sm:py-12">
                  <FadeUp>
                    <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[13px] font-medium">
                      <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sage opacity-75" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-sage" />
                      </span>
                      Zero-install conversion &amp; consent guard
                    </p>
                  </FadeUp>
                  <AnimatedHeadline
                    text="Catch broken ad pixels and pre-consent leaks before they burn spend."
                    className="mt-4 max-w-[600px] text-[34px] leading-[1.08] font-semibold tracking-[-0.03em] sm:text-[48px]"
                  />
                  <FadeUp delay={0.45}>
                    <p className="mt-4 max-w-xl text-[16px] text-white/85">
                      Paste any store URL. We test GA4, Google Ads, Meta and TikTok across Pre-Consent, Reject All and Accept All in about 20 seconds.
                    </p>
                  </FadeUp>
                  <FadeUp delay={0.6} className="mt-7 max-w-[680px]">
                    <HomepageScanner initialUrl={url ?? ""} />
                  </FadeUp>
                </div>
                <div className="relative h-[300px] sm:h-[380px] lg:h-full lg:min-h-[520px]">
                  <Hero3D className="absolute inset-0" />
                  <p className="pointer-events-none absolute right-5 bottom-4 hidden text-[12px] text-white/60 lg:block">Tip: click the shapes</p>
                </div>
              </div>
            </section>

            {/* Animated stats */}
            <RevealGroup className="grid grid-cols-2 gap-3 lg:grid-cols-4" stagger={0.06}>
              {[
                { v: <CountUp to={3} />, l: "consent states tested" },
                { v: <CountUp to={4} />, l: "ad & analytics platforms" },
                { v: <CountUp to={20} prefix="~" suffix="s" />, l: "per homepage audit" },
                { v: <CountUp to={0} />, l: "lines of code to install" },
              ].map((s) => (
                <RevealItem key={s.l}>
                  <div className="rounded-[18px] bg-surface px-5 py-4">
                    <p className="text-[34px] leading-none font-semibold tracking-[-0.02em] text-forest">{s.v}</p>
                    <p className="mt-1.5 text-[14px] text-ink-secondary">{s.l}</p>
                  </div>
                </RevealItem>
              ))}
            </RevealGroup>

            {/* Three consent states as 3D tilt tiles */}
            <RevealGroup className="grid gap-3 sm:grid-cols-3">
              {STATES.map((s) => (
                <RevealItem key={s.label}>
                  <TiltCard className="rounded-[var(--radius-tile)]">
                    <div className={`rounded-[var(--radius-tile)] p-5 text-white ${s.color}`}>
                      <p className="flex items-center gap-2 text-[16px] font-semibold [transform:translateZ(30px)]">
                        <s.icon className="h-[18px] w-[18px]" />
                        {s.label}
                      </p>
                      <div className="mt-6 flex items-center gap-2.5 [transform:translateZ(45px)]">
                        <span className="text-[38px] leading-none font-semibold tracking-[-0.02em]">{s.n}</span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold text-ink-primary">{s.pill}</span>
                      </div>
                      <p className="mt-2 text-[13px] text-white/85 [transform:translateZ(20px)]">{s.caption}</p>
                    </div>
                  </TiltCard>
                </RevealItem>
              ))}
            </RevealGroup>

            {/* Interactive demo */}
            <Reveal>
              <ConsentSimulator />
            </Reveal>

            {/* Tools + vendors */}
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
              <Reveal>
                <Panel title="Free tools" count={`${TOOL_PAGES.length} checkers`} action={<ViewAll href="/tools" />} className="bg-[#f8f8f6]">
                  <RevealGroup className="grid gap-3 sm:grid-cols-2" stagger={0.06}>
                    {TOOL_PAGES.map((t) => (
                      <RevealItem key={t.slug}>
                        <TiltCard className="h-full rounded-[18px]" max={6}>
                          <a href={`/tools/${t.slug}`} className="flex h-full items-start justify-between gap-3 rounded-[18px] bg-surface p-4">
                            <div className="min-w-0">
                              <p className="text-[16px] font-semibold">{t.title}</p>
                              <p className="mt-1 line-clamp-2 text-[13px] text-ink-tertiary">{t.metaDescription}</p>
                            </div>
                            <ArrowUpRight className="h-4 w-4 shrink-0 text-forest" />
                          </a>
                        </TiltCard>
                      </RevealItem>
                    ))}
                  </RevealGroup>
                </Panel>
              </Reveal>

              <Reveal delay={0.1}>
                <aside className="space-y-3 rounded-[var(--radius-tile)] bg-[#f8f8f6] p-3 sm:p-4">
                  <div className="rounded-full bg-well p-1 text-center text-[15px] font-medium">
                    <span className="block rounded-full bg-forest py-2 text-white">What every audit checks</span>
                  </div>
                  <RevealGroup className="space-y-2.5" stagger={0.07}>
                    {VENDORS.map((v, i) => (
                      <RevealItem key={v.name}>
                        <div className="group rounded-[18px] bg-surface p-4 transition-transform hover:-translate-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[15px] font-semibold">{v.name}</p>
                            <span className="text-[12px] text-ink-tertiary tabular-nums">0{i + 1}</span>
                          </div>
                          <p className="mt-0.5 text-[13px] text-ink-tertiary">{v.detail}</p>
                          <div className="mt-3 flex gap-1.5" aria-hidden="true">
                            {["bg-mustard", "bg-sky", "bg-violet"].map((c, k) => (
                              <span key={c} className={`h-[6px] flex-1 origin-left rounded-full ${c} transition-transform duration-500 group-hover:scale-y-150`} style={{ transitionDelay: `${k * 60}ms` }} />
                            ))}
                          </div>
                        </div>
                      </RevealItem>
                    ))}
                  </RevealGroup>
                </aside>
              </Reveal>
            </div>
          </div>
        </div>

        <section id="pricing" className={`scroll-mt-6 ${frame}`}>
          <div className="rounded-[28px] bg-well p-4 sm:p-6">
            <Reveal className="mb-5 px-1">
              <h2 className="text-[30px] font-semibold tracking-[-0.02em]">Daily checkout monitoring</h2>
              <p className="mt-1 text-[15px] text-ink-secondary">
                The free audit checks your homepage. Plans replay Add to Cart and Checkout on a schedule and alert you when tracking breaks.
              </p>
            </Reveal>
            <RevealGroup className="grid gap-3 md:grid-cols-3">
              {PLANS.map(({ tier, color, blurb }) => {
                const p = PLAN_LIMITS[tier];
                return (
                  <RevealItem key={tier} className="h-full">
                    <TiltCard className="h-full rounded-[var(--radius-tile)]" max={5} glare={false}>
                      <div className="flex h-full flex-col rounded-[var(--radius-tile)] bg-surface p-2">
                        <div className={`rounded-[18px] p-5 text-white ${color}`}>
                          <p className="text-[16px] font-semibold">{p.label}</p>
                          <p className="mt-5 text-[38px] leading-none font-semibold tracking-tight">
                            $<CountUp to={p.priceUsdMonthly} />
                            <span className="text-[14px] font-normal text-white/80">/month</span>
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
                        <a
                          href="/login"
                          className="mx-3 mt-auto mb-3 inline-flex items-center justify-center rounded-full bg-forest px-5 py-2.5 text-[14px] font-medium text-white transition-transform hover:scale-[1.03] hover:bg-forest-deep"
                        >
                          Start with {p.label}
                        </a>
                      </div>
                    </TiltCard>
                  </RevealItem>
                );
              })}
            </RevealGroup>
          </div>
        </section>
      </main>
    </div>
  );
}
