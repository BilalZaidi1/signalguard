import type { Metadata } from "next";
import { SiteNav } from "@/components/site/SiteNav";
import { TOOL_PAGES } from "@/lib/tools";

export const metadata: Metadata = {
  title: "Free Tracking & Consent Tools — SignalGuard",
  description:
    "Free 20-second tests for Google Consent Mode v2, Meta Pixel leaks, Shopify tag health and cookie banner blocking.",
};

export default function ToolsIndexPage() {
  return (
    <div className="min-h-screen bg-canvas">
      <SiteNav />
      <main className="mx-auto max-w-3xl px-4 pt-16 pb-24 sm:px-6">
        <h1 className="text-[32px] font-semibold tracking-[-0.03em] text-ink-primary">Free tracking &amp; consent tools</h1>
        <p className="mt-3 text-[15px] text-ink-secondary">No signup. Paste a URL and get a report in about 20 seconds.</p>
        <ul className="mt-8 space-y-3">
          {TOOL_PAGES.map((t) => (
            <li key={t.slug}>
              <a
                href={`/tools/${t.slug}`}
                className="block rounded-[8px] border border-border-hairline bg-surface px-5 py-4 hover:bg-subtle"
              >
                <p className="text-[15px] font-semibold text-ink-primary">{t.title}</p>
                <p className="mt-1 text-[13px] text-ink-secondary">{t.metaDescription}</p>
              </a>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
