import type { Metadata } from "next";
import { ArrowUpRight } from "@/components/dashboard/ui";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { Section } from "@/components/site/Section";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteNav } from "@/components/site/SiteNav";
import { HELP_ARTICLES, HELP_GROUPS } from "@/lib/help";

export const metadata: Metadata = {
  title: "Help center — SignalGuard",
  description: "How SignalGuard audits work, what the health score and findings mean, and how to set up monitoring, alerts, teams and billing.",
};

export default function HelpIndexPage() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <SiteNav tone="dark" />
      <main>
        <section className="relative overflow-hidden bg-forest text-white">
          <div className="pointer-events-none absolute -top-40 -right-40 h-[520px] w-[520px] rounded-full bg-sage/20 blur-3xl" aria-hidden="true" />
          <Reveal className="relative mx-auto max-w-[900px] px-5 pt-[150px] pb-24 text-center sm:px-8">
            <p className="text-[14px] font-semibold tracking-wide text-sage uppercase">Help center</p>
            <h1 className="mt-3 text-[40px] leading-[1.06] font-semibold tracking-[-0.035em] sm:text-[58px]">How can we help?</h1>
            <p className="mx-auto mt-5 max-w-xl text-[18px] text-white/80">
              How audits and scores work, and how to set up monitoring, alerts, your team and billing.
            </p>
          </Reveal>
        </section>

        {HELP_GROUPS.map((group, i) => {
          const articles = HELP_ARTICLES.filter((a) => a.group === group);
          return (
            <Section key={group} tone={i % 2 === 0 ? "white" : "canvas"}>
              <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-[220px_1fr]">
                <Reveal>
                  <h2 className="text-[28px] font-semibold tracking-[-0.02em]">{group}</h2>
                </Reveal>
                <RevealGroup className="divide-y divide-border-strong border-y border-border-strong" stagger={0.05}>
                  {articles.map((a) => (
                    <RevealItem key={a.slug}>
                      <a href={`/help/${a.slug}`} className="group flex items-center justify-between gap-6 py-6">
                        <div className="min-w-0">
                          <p className="text-[20px] font-semibold tracking-[-0.01em] transition-colors group-hover:text-forest">{a.title}</p>
                          <p className="mt-1 text-[15px] text-ink-secondary">{a.summary}</p>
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
          );
        })}
      </main>
      <SiteFooter />
    </div>
  );
}
