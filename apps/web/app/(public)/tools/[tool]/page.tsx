import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Hero3D } from "@/components/motion/Hero3D";
import { AnimatedHeadline, FadeUp } from "@/components/motion/HeroIntro";
import { HomepageScanner } from "@/components/audit/HomepageScanner";
import { SiteNav } from "@/components/site/SiteNav";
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
    <div className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }}
      />
      <SiteNav />

      <main className="mx-auto mt-6 max-w-[1240px] px-3 pb-24 sm:px-6">
        <div className="rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3">
        <div className="rounded-[28px] bg-well p-3 sm:p-4">
        <section className="relative overflow-hidden rounded-[var(--radius-tile)] bg-forest text-white">
          <div className="grid items-center lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <div className="relative z-10 px-6 py-9 sm:px-10 sm:py-12">
              <FadeUp><p className="inline-flex rounded-full bg-white/15 px-3 py-1 text-[13px] font-medium">{page.eyebrow}</p></FadeUp>
              <AnimatedHeadline text={page.headline} className="mt-4 max-w-[620px] text-[32px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[42px]" />
              <FadeUp delay={0.4}><p className="mt-4 max-w-xl text-[16px] text-white/85">{page.intro}</p></FadeUp>
              <FadeUp delay={0.55} className="mt-7 max-w-[680px]">
                <HomepageScanner />
              </FadeUp>
            </div>
            <div className="relative h-[280px] sm:h-[340px] lg:h-full lg:min-h-[480px]">
              <Hero3D className="absolute inset-0" />
            </div>
          </div>
        </section>

        <section className="mx-auto mt-10 max-w-3xl">
          <h2 className="text-[20px] font-semibold tracking-tight text-ink-primary">What the {page.title} checks</h2>
          <ul className="mt-5 divide-y divide-border-hairline rounded-[var(--radius-tile)] bg-surface">
            {page.checks.map((c) => (
              <li key={c.label} className="px-5 py-4">
                <p className="text-[14px] font-semibold text-ink-primary">{c.label}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-secondary">{c.detail}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto mt-10 max-w-3xl">
          <h2 className="text-[20px] font-semibold tracking-tight text-ink-primary">Frequently asked questions</h2>
          <div className="mt-5 space-y-3">
            {page.faqs.map((f) => (
              <details key={f.q} className="group rounded-[18px] bg-surface px-5 py-4">
                <summary className="cursor-pointer list-none text-[14px] font-semibold text-ink-primary">
                  {f.q}
                </summary>
                <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto mt-10 max-w-3xl rounded-[var(--radius-tile)] bg-mustard px-6 py-6">
          <h2 className="text-[16px] font-semibold text-ink-primary">Checked once. Broken next deploy?</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
            This test covers one page. SignalGuard Monitoring re-runs your Add to Cart and Checkout journeys every day
            and alerts Slack the moment a pixel breaks or consent leaks. Plans from $39/month.
          </p>
          <a
            href="/dashboard"
            className="mt-4 inline-flex rounded-full bg-ink-primary px-5 py-2.5 text-[14px] font-medium text-white"
          >
            Start daily monitoring
          </a>
        </section>

        <nav className="mx-auto mt-10 max-w-3xl" aria-label="Other free tools">
          <h2 className="text-[17px] font-semibold text-ink-primary">More free tools</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3">
            {others.map((t) => (
              <li key={t.slug}>
                <a
                  href={`/tools/${t.slug}`}
                  className="block rounded-full bg-surface px-4 py-3 text-[14px] font-medium text-ink-primary hover:bg-subtle"
                >
                  {t.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        </div>
        </div>
      </main>
    </div>
  );
}
