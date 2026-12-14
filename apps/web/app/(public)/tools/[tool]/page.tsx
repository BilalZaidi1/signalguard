import type { Metadata } from "next";
import { notFound } from "next/navigation";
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
    <div className="min-h-screen bg-canvas">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }}
      />
      <SiteNav />

      <main className="mx-auto max-w-[1120px] px-4 pt-16 pb-24 sm:px-6">
        <section className="flex flex-col items-center text-center">
          <div className="mb-5 inline-flex items-center rounded-[6px] border border-border-hairline bg-surface px-3 py-1 text-[11px] font-semibold tracking-[0.06em] text-ink-secondary uppercase">
            {page.eyebrow}
          </div>
          <h1 className="max-w-3xl text-[32px] leading-[1.15] font-semibold tracking-[-0.03em] text-ink-primary sm:text-[40px]">
            {page.headline}
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-secondary">{page.intro}</p>
          <div className="mt-10 flex w-full justify-center text-left">
            <HomepageScanner />
          </div>
        </section>

        <section className="mx-auto mt-20 max-w-3xl">
          <h2 className="text-[20px] font-semibold tracking-tight text-ink-primary">What the {page.title} checks</h2>
          <ul className="mt-5 divide-y divide-border-hairline rounded-[8px] border border-border-hairline bg-surface">
            {page.checks.map((c) => (
              <li key={c.label} className="px-5 py-4">
                <p className="text-[14px] font-semibold text-ink-primary">{c.label}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-secondary">{c.detail}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto mt-16 max-w-3xl">
          <h2 className="text-[20px] font-semibold tracking-tight text-ink-primary">Frequently asked questions</h2>
          <div className="mt-5 space-y-3">
            {page.faqs.map((f) => (
              <details key={f.q} className="group rounded-[8px] border border-border-hairline bg-surface px-5 py-4">
                <summary className="cursor-pointer list-none text-[14px] font-semibold text-ink-primary">
                  {f.q}
                </summary>
                <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto mt-16 max-w-3xl rounded-[8px] border border-border-strong bg-surface px-6 py-6">
          <h2 className="text-[16px] font-semibold text-ink-primary">Checked once. Broken next deploy?</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
            This test covers one page. SignalGuard Monitoring re-runs your Add to Cart and Checkout journeys every day
            and alerts Slack the moment a pixel breaks or consent leaks. Plans from $39/month.
          </p>
          <a
            href="/dashboard"
            className="mt-4 inline-flex rounded-[6px] bg-ink-primary px-4 py-2 text-[13px] font-medium text-canvas"
          >
            Start daily monitoring
          </a>
        </section>

        <nav className="mx-auto mt-16 max-w-3xl" aria-label="Other free tools">
          <h2 className="text-[13px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">More free tools</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3">
            {others.map((t) => (
              <li key={t.slug}>
                <a
                  href={`/tools/${t.slug}`}
                  className="block rounded-[6px] border border-border-hairline bg-surface px-4 py-3 text-[13px] font-medium text-ink-primary hover:bg-subtle"
                >
                  {t.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </main>
    </div>
  );
}
