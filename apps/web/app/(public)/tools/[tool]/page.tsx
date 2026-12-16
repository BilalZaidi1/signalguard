import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Hero3D } from "@/components/motion/Hero3D";
import { AnimatedHeadline, FadeUp } from "@/components/motion/HeroIntro";
import { HomepageScanner } from "@/components/audit/HomepageScanner";
import { SiteNav } from "@/components/site/SiteNav";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Section, SectionHeading } from "@/components/site/Section";
import { Reveal, RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { ArrowUpRight } from "@/components/dashboard/ui";
import { TOOL_PAGES, getToolPage } from "@/lib/tools";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://signalguard.dev";

export const dynamicParams = false;

export function generateStaticParams() {
  return TOOL_PAGES.map((t) => ({ tool: t.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tool: string }>;
}): Promise<Metadata> {
  const { tool } = await params;
  const page = getToolPage(tool);
  if (!page) return {};
  const url = `${APP_URL}/tools/${page.slug}`;
  return {
    title: page.metaTitle,
    description: page.metaDescription,
    alternates: { canonical: url },
    openGraph: { title: page.metaTitle, description: page.metaDescription, url, type: "website" },
  };
}

export default async function ToolPageRoute({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  const page = getToolPage(tool);
  if (!page) notFound();

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: page.faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
  const others = TOOL_PAGES.filter((t) => t.slug !== page.slug);

  return (
    <div className="min-h-screen overflow-x-clip">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }}
      />
      <SiteNav tone="dark" />

      <main>
        <section className="relative overflow-hidden bg-forest text-white">
          <div className="pointer-events-none absolute -top-40 -left-40 h-[520px] w-[520px] rounded-full bg-sage/20 blur-3xl" aria-hidden="true" />
          <div className="mx-auto grid max-w-[1200px] items-center gap-6 px-5 pt-[120px] pb-16 sm:px-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:pt-[140px] lg:pb-24">
            <div className="relative z-10">
              <FadeUp><p className="inline-flex rounded-full bg-white/15 px-3 py-1 text-[13px] font-medium">{page.eyebrow}</p></FadeUp>
              <AnimatedHeadline text={page.headline} className="mt-5 max-w-[640px] text-[38px] leading-[1.06] font-semibold tracking-[-0.035em] sm:text-[52px]" />
              <FadeUp delay={0.4}><p className="mt-5 max-w-xl text-[18px] leading-relaxed text-white/80">{page.intro}</p></FadeUp>
              <FadeUp delay={0.55} className="mt-8 max-w-[640px]">
                <HomepageScanner />
              </FadeUp>
            </div>
            <div className="relative h-[300px] sm:h-[380px] lg:h-[500px]">
              <Hero3D className="absolute inset-0" />
            </div>
          </div>
        </section>

        <Section tone="white">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-20">
            <SectionHeading align="left" eyebrow="What it checks" title={`Inside the ${page.title}`} />
            <RevealGroup className="divide-y divide-border-hairline border-y border-border-hairline" stagger={0.06}>
              {page.checks.map((c, i) => (
                <RevealItem key={c.label}>
                  <div className="flex gap-5 py-6">
                    <span className="pt-1 text-[14px] font-semibold text-ink-tertiary tabular-nums">0{i + 1}</span>
                    <div>
                      <p className="text-[19px] font-semibold tracking-[-0.01em]">{c.label}</p>
                      <p className="mt-1 text-[15px] leading-relaxed text-ink-secondary">{c.detail}</p>
                    </div>
                  </div>
                </RevealItem>
              ))}
            </RevealGroup>
          </div>
        </Section>

        <Section>
          <SectionHeading eyebrow="FAQ" title="Frequently asked questions" />
          <Reveal className="mx-auto mt-12 max-w-3xl divide-y divide-border-strong border-y border-border-strong">
            {page.faqs.map((f) => (
              <details key={f.q} className="group py-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[18px] font-semibold">
                  {f.q}
                  <span className="text-[24px] leading-none font-normal text-forest transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-ink-secondary">{f.a}</p>
              </details>
            ))}
          </Reveal>
        </Section>

        <section className="relative overflow-hidden bg-forest text-white">
          <div className="pointer-events-none absolute -right-32 -bottom-32 h-[420px] w-[420px] rounded-full bg-sage/25 blur-3xl" aria-hidden="true" />
          <Reveal className="relative mx-auto max-w-[900px] px-5 py-24 text-center sm:px-8">
            <h2 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[46px]">Checked once. Broken next deploy?</h2>
            <p className="mx-auto mt-5 max-w-xl text-[18px] text-white/80">
              This test covers one page. SignalGuard Monitoring re-runs your Add to Cart and Checkout journeys every day and alerts Slack the moment a pixel breaks or consent leaks. Plans from $39/month.
            </p>
            <a href="/login" className="mt-9 inline-flex rounded-full bg-white px-7 py-3.5 text-[16px] font-semibold text-forest transition-transform hover:scale-[1.04]">
              Start daily monitoring
            </a>
          </Reveal>
        </section>

        <Section tone="white">
          <nav aria-label="Other free tools">
            <SectionHeading eyebrow="More free tools" title="Run another check" />
            <ul className="mx-auto mt-12 grid max-w-4xl gap-x-10 sm:grid-cols-3">
              {others.map((t) => (
                <li key={t.slug} className="border-t border-border-strong">
                  <a href={`/tools/${t.slug}`} className="group flex items-center justify-between gap-4 py-5 text-[17px] font-semibold hover:text-forest">
                    {t.title}
                    <ArrowUpRight className="h-4 w-4 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </Section>
      </main>

      <SiteFooter />
    </div>
  );
}
