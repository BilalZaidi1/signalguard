import { Ban, BellRing, CheckCheck, EyeOff, GitBranch, Mail, Route, ShieldCheck } from "lucide-react";
import { PLAN_LIMITS } from "@signalguard/core";
import { HomepageScanner } from "@/components/audit/HomepageScanner";
import { ArrowUpRight } from "@/components/dashboard/ui";
import { ConsentSimulator } from "@/components/motion/ConsentSimulator";
import { CountUp } from "@/components/motion/CountUp";
import { Hero3D } from "@/components/motion/Hero3D";
import { AnimatedHeadline, FadeUp } from "@/components/motion/HeroIntro";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { TiltCard } from "@/components/motion/TiltCard";
import { Section, SectionHeading } from "@/components/site/Section";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteNav } from "@/components/site/SiteNav";
import { TOOL_PAGES } from "@/lib/tools";

const STATES = [
  { color: "bg-mustard", text: "text-mustard", icon: EyeOff, label: "Pre-Consent", n: "01", caption: "We load the page and touch nothing. Any ad or analytics request before the banner is answered is a leak." },
  { color: "bg-sky", text: "text-sky", icon: Ban, label: "Reject All", n: "02", caption: "We click Reject All, like a privacy-minded shopper, and confirm the ad pixels stay silent." },
  { color: "bg-violet", text: "text-violet", icon: CheckCheck, label: "Accept All", n: "03", caption: "We accept and check every tag fires exactly once, with value, currency and event IDs intact." },
];

const VENDORS = [
  { name: "Google Analytics 4", detail: "page_view and purchase, plus Consent Mode v2 gcs/gcd signals" },
  { name: "Google Ads", detail: "Conversion and remarketing pings, and what fires before consent" },
  { name: "Meta Pixel", detail: "PageView, AddToCart and Purchase, with event_id for dedup" },
  { name: "TikTok Pixel", detail: "Pageview and CompletePayment, including duplicate fires" },
];

const FEATURES = [
  { icon: Route, title: "Daily checkout journeys", body: "Describe Add to Cart and Checkout in plain English. We replay them in a real browser on your schedule." },
  { icon: BellRing, title: "Instant Slack and email alerts", body: "When a pixel stops firing or consent starts leaking, you get an incident with what changed and how to fix it." },
  { icon: GitBranch, title: "Re-verify on every deploy", body: "A deploy webhook re-runs your journeys right after a release, so a theme change can't quietly break tracking." },
  { icon: ShieldCheck, title: "Client status pages", body: "Agencies share a branded page showing each client that their tracking and consent are verified." },
  { icon: Mail, title: "Monday digest", body: "One weekly email: funnels checked, runs completed, leaks open and incidents resolved." },
];

const PLANS = [
  { tier: "site", color: "bg-mustard", blurb: "One store, daily checkout monitoring." },
  { tier: "agency", color: "bg-sky", blurb: "Client fleet, status pages, deploy webhooks.", featured: true },
  { tier: "scale", color: "bg-violet", blurb: "Large portfolios and frequent schedules." },
] as const;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  const { url } = await searchParams;

  return (
    <div className="min-h-screen overflow-x-clip">
      <SiteNav tone="dark" />

      <main>
        {/* ── Hero ─────────────────────────────────────────── */}
        <section id="scan" className="relative overflow-hidden bg-forest text-white">
          <div className="pointer-events-none absolute -top-40 -left-40 h-[520px] w-[520px] rounded-full bg-sage/20 blur-3xl" aria-hidden="true" />
          <div className="mx-auto grid max-w-[1200px] items-center gap-6 px-5 pt-[120px] pb-16 sm:px-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:pt-[140px] lg:pb-24">
            <div className="relative z-10">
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
                className="mt-5 max-w-[620px] text-[40px] leading-[1.05] font-semibold tracking-[-0.035em] sm:text-[58px]"
              />
              <FadeUp delay={0.45}>
                <p className="mt-5 max-w-xl text-[18px] leading-relaxed text-white/80">
                  Paste any store URL. We test GA4, Google Ads, Meta and TikTok across Pre-Consent, Reject All and Accept All in about 20 seconds.
                </p>
              </FadeUp>
              <FadeUp delay={0.6} className="mt-8 max-w-[640px]">
                <HomepageScanner initialUrl={url ?? ""} />
              </FadeUp>
            </div>
            <div className="relative h-[320px] sm:h-[400px] lg:h-[560px]">
              <Hero3D className="absolute inset-0" />
              <p className="pointer-events-none absolute right-2 bottom-0 hidden text-[12px] text-white/50 lg:block">Tip: click the shapes</p>
            </div>
          </div>

          {/* Stats strip */}
          <div className="border-t border-white/15">
            <RevealGroup className="mx-auto grid max-w-[1200px] grid-cols-2 px-5 sm:px-8 lg:grid-cols-4" stagger={0.06}>
              {[
                { v: <CountUp to={3} />, l: "consent states tested" },
                { v: <CountUp to={4} />, l: "ad & analytics platforms" },
                { v: <CountUp to={20} prefix="~" suffix="s" />, l: "per homepage audit" },
                { v: <CountUp to={0} />, l: "lines of code to install" },
              ].map((s, i) => (
                <RevealItem key={s.l}>
                  <div className={`py-8 ${i % 2 === 1 ? "pl-6" : ""} ${i > 0 ? "lg:border-l lg:border-white/15 lg:pl-8" : ""}`}>
                    <p className="text-[40px] leading-none font-semibold tracking-[-0.03em]">{s.v}</p>
                    <p className="mt-2 text-[14px] text-white/70">{s.l}</p>
                  </div>
                </RevealItem>
              ))}
            </RevealGroup>
          </div>
        </section>

        {/* ── How it works ─────────────────────────────────── */}
        <Section id="how-it-works" tone="white">
          <SectionHeading
            eyebrow="How it works"
            title="One URL. Three consent states. A clear verdict."
            intro="Every audit opens your store in a fresh EU or US browser and runs it three times, the way real shoppers answer your cookie banner."
          />
          <RevealGroup className="relative mt-16 grid gap-12 md:grid-cols-3 md:gap-10">
            <div className="pointer-events-none absolute top-8 right-[16%] left-[16%] hidden border-t-2 border-dashed border-border-strong md:block" aria-hidden="true" />
            {STATES.map((s) => (
              <RevealItem key={s.label} className="relative text-center">
                <div className={`relative mx-auto flex h-16 w-16 items-center justify-center rounded-full text-white shadow-[0_12px_30px_-12px_rgb(0_0_0/0.4)] ${s.color}`}>
                  <s.icon className="h-7 w-7" />
                </div>
                <p className={`mt-6 text-[13px] font-semibold tracking-widest ${s.text}`}>STEP {s.n}</p>
                <h3 className="mt-1 text-[24px] font-semibold tracking-[-0.02em]">{s.label}</h3>
                <p className="mx-auto mt-3 max-w-[300px] text-[16px] leading-relaxed text-ink-secondary">{s.caption}</p>
              </RevealItem>
            ))}
          </RevealGroup>
        </Section>

        {/* ── Interactive demo ─────────────────────────────── */}
        <Section>
          <SectionHeading
            eyebrow="See it in action"
            title="Watch a 3-state audit run"
            intro="An example store with two common mistakes. Switch states to see which requests leak, which are blocked and which fire correctly."
          />
          <Reveal className="mt-12">
            <ConsentSimulator heading={false} />
          </Reveal>
        </Section>

        {/* ── Coverage ─────────────────────────────────────── */}
        <Section tone="white">
          <div className="grid gap-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-20">
            <SectionHeading
              align="left"
              eyebrow="Coverage"
              title="The tags your ad spend depends on"
              intro="We read the actual network requests, not your tag manager settings, so you see what really reaches Google, Meta and TikTok."
            />
            <RevealGroup className="divide-y divide-border-hairline border-y border-border-hairline" stagger={0.07}>
              {VENDORS.map((v, i) => (
                <RevealItem key={v.name}>
                  <div className="group flex items-start gap-5 py-6">
                    <span className="pt-1 text-[14px] font-semibold text-ink-tertiary tabular-nums">0{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[20px] font-semibold tracking-[-0.01em]">{v.name}</p>
                      <p className="mt-1 text-[15px] text-ink-secondary">{v.detail}</p>
                    </div>
                    <div className="mt-2 hidden w-28 shrink-0 gap-1.5 sm:flex" aria-hidden="true">
                      {["bg-mustard", "bg-sky", "bg-violet"].map((c, k) => (
                        <span key={c} className={`h-[6px] flex-1 rounded-full ${c} transition-transform duration-500 group-hover:scale-y-[2]`} style={{ transitionDelay: `${k * 60}ms` }} />
                      ))}
                    </div>
                  </div>
                </RevealItem>
              ))}
            </RevealGroup>
          </div>
        </Section>

        {/* ── Monitoring features ─────────────────────────── */}
        <Section>
          <SectionHeading
            eyebrow="Beyond the free audit"
            title="Monitoring that runs while you sleep"
            intro="The free audit checks your homepage once. A plan watches the pages that make money, every day."
          />
          <RevealGroup className="mt-16 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3" stagger={0.06}>
            {FEATURES.map((f) => (
              <RevealItem key={f.title}>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-forest">
                  <f.icon className="h-6 w-6" />
                </div>
                <h3 className="mt-5 text-[20px] font-semibold tracking-[-0.01em]">{f.title}</h3>
                <p className="mt-2 text-[16px] leading-relaxed text-ink-secondary">{f.body}</p>
              </RevealItem>
            ))}
          </RevealGroup>
        </Section>

        {/* ── Pricing ─────────────────────────────────────── */}
        <Section id="pricing" tone="white">
          <SectionHeading
            eyebrow="Pricing"
            title="Simple plans, cancel any time"
            intro="Start with the free audit. Upgrade when you want daily checkout monitoring and alerts."
          />
          <RevealGroup className="mt-14 grid items-stretch gap-6 md:grid-cols-3">
            {PLANS.map((plan) => {
              const p = PLAN_LIMITS[plan.tier];
              const featured = "featured" in plan && plan.featured;
              return (
                <RevealItem key={plan.tier} className="h-full">
                  <TiltCard className="h-full rounded-[28px]" max={5} glare={false}>
                    <div className={`relative flex h-full flex-col rounded-[28px] border p-7 ${featured ? "border-forest bg-forest text-white" : "border-border-hairline bg-canvas"}`}>
                      {featured && <span className="absolute -top-3 left-7 rounded-full bg-mustard px-3 py-1 text-[12px] font-semibold text-ink-primary">Most popular</span>}
                      <span className={`h-3 w-10 rounded-full ${plan.color}`} />
                      <p className="mt-5 text-[20px] font-semibold">{p.label}</p>
                      <p className={`mt-1 text-[15px] ${featured ? "text-white/75" : "text-ink-secondary"}`}>{plan.blurb}</p>
                      <p className="mt-6 text-[48px] leading-none font-semibold tracking-[-0.03em]">
                        $<CountUp to={p.priceUsdMonthly} />
                        <span className={`text-[16px] font-medium ${featured ? "text-white/70" : "text-ink-tertiary"}`}> /month</span>
                      </p>
                      <ul className={`mt-7 mb-8 space-y-3 text-[15px] ${featured ? "text-white/85" : "text-ink-secondary"}`}>
                        {[
                          `${p.domains} monitored domain${p.domains === 1 ? "" : "s"}`,
                          `${p.activeJourneys} active checkout journeys`,
                          "Slack and email alerts, Monday digest",
                          ...(p.statusPages ? ["Branded client status pages"] : []),
                          ...(p.deployWebhooks ? ["Re-verify on every deploy"] : []),
                        ].map((item) => (
                          <li key={item} className="flex gap-2.5">
                            <CheckCheck className={`mt-0.5 h-4 w-4 shrink-0 ${featured ? "text-sage" : "text-forest"}`} />
                            {item}
                          </li>
                        ))}
                      </ul>
                      <a
                        href="/login"
                        className={`mt-auto inline-flex items-center justify-center rounded-full px-5 py-3 text-[15px] font-medium transition-transform hover:scale-[1.03] ${featured ? "bg-white text-forest" : "bg-forest text-white hover:bg-forest-deep"}`}
                      >
                        Start with {p.label}
                      </a>
                    </div>
                  </TiltCard>
                </RevealItem>
              );
            })}
          </RevealGroup>
        </Section>

        {/* ── Free tools ──────────────────────────────────── */}
        <Section>
          <div className="grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-20">
            <SectionHeading
              align="left"
              eyebrow="Free tools"
              title="Focused checks, no signup"
              intro="Each tool runs the same browser audit with a report built around one question."
            />
            <RevealGroup className="divide-y divide-border-strong border-y border-border-strong" stagger={0.06}>
              {TOOL_PAGES.map((t) => (
                <RevealItem key={t.slug}>
                  <a href={`/tools/${t.slug}`} className="group flex items-center justify-between gap-6 py-6">
                    <div className="min-w-0">
                      <p className="text-[20px] font-semibold tracking-[-0.01em] transition-colors group-hover:text-forest">{t.title}</p>
                      <p className="mt-1 line-clamp-2 text-[15px] text-ink-secondary">{t.metaDescription}</p>
                    </div>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border-strong transition-all group-hover:border-forest group-hover:bg-forest group-hover:text-white">
                      <ArrowUpRight className="h-4 w-4" />
                    </span>
                  </a>
                </RevealItem>
              ))}
            </RevealGroup>
          </div>
        </Section>

        {/* ── Final CTA ───────────────────────────────────── */}
        <section className="relative overflow-hidden bg-forest text-white">
          <div className="pointer-events-none absolute -right-32 -bottom-32 h-[420px] w-[420px] rounded-full bg-sage/25 blur-3xl" aria-hidden="true" />
          <Reveal className="relative mx-auto max-w-[900px] px-5 py-24 text-center sm:px-8 sm:py-28">
            <h2 className="text-[36px] leading-[1.08] font-semibold tracking-[-0.03em] sm:text-[52px]">Find out what your store is leaking in 20 seconds.</h2>
            <p className="mx-auto mt-5 max-w-xl text-[18px] text-white/80">No install, no signup. Paste a URL and get a shareable report.</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <a href="#scan" className="rounded-full bg-white px-7 py-3.5 text-[16px] font-semibold text-forest transition-transform hover:scale-[1.04]">Run a free audit</a>
              <a href="/login" className="rounded-full border border-white/40 px-7 py-3.5 text-[16px] font-semibold text-white transition-colors hover:bg-white/10">Start monitoring</a>
            </div>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
