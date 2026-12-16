import type { Metadata } from "next";
import { ArrowUpRight } from "@/components/dashboard/ui";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { Section } from "@/components/site/Section";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteNav } from "@/components/site/SiteNav";
import { TOOL_PAGES } from "@/lib/tools";

export const metadata: Metadata = {
  title: "Free Tracking & Consent Tools — SignalGuard",
  description:
    "Free 20-second tests for Google Consent Mode v2, Meta Pixel leaks, Shopify tag health and cookie banner blocking.",
};

export default function ToolsIndexPage() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <SiteNav tone="dark" />
      <main>
        <section className="relative overflow-hidden bg-forest text-white">
          <div className="pointer-events-none absolute -top-40 -left-40 h-[520px] w-[520px] rounded-full bg-sage/20 blur-3xl" aria-hidden="true" />
          <Reveal className="relative mx-auto max-w-[900px] px-5 pt-[150px] pb-24 text-center sm:px-8">
            <p className="text-[14px] font-semibold tracking-wide text-sage uppercase">Free tools</p>
            <h1 className="mt-3 text-[40px] leading-[1.06] font-semibold tracking-[-0.035em] sm:text-[58px]">Free tracking &amp; consent tools</h1>
            <p className="mx-auto mt-5 max-w-lg text-[18px] text-white/80">No signup. Paste a URL and get a report in about 20 seconds.</p>
          </Reveal>
        </section>
        <Section tone="white">
          <RevealGroup className="mx-auto max-w-4xl divide-y divide-border-strong border-y border-border-strong" stagger={0.06}>
            {TOOL_PAGES.map((t) => (
              <RevealItem key={t.slug}>
                <a href={`/tools/${t.slug}`} className="group flex items-center justify-between gap-6 py-8">
                  <div className="min-w-0">
                    <p className="text-[24px] font-semibold tracking-[-0.02em] transition-colors group-hover:text-forest">{t.title}</p>
                    <p className="mt-1.5 text-[16px] text-ink-secondary">{t.metaDescription}</p>
                  </div>
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border-strong transition-all group-hover:border-forest group-hover:bg-forest group-hover:text-white">
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </a>
              </RevealItem>
            ))}
          </RevealGroup>
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}
