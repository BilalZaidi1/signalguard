import type { Metadata } from "next";
import { Hero } from "@/components/dashboard/ui";
import { SiteNav } from "@/components/site/SiteNav";
import { TOOL_PAGES } from "@/lib/tools";

export const metadata: Metadata = {
  title: "Free Tracking & Consent Tools — SignalGuard",
  description:
    "Free 20-second tests for Google Consent Mode v2, Meta Pixel leaks, Shopify tag health and cookie banner blocking.",
};

export default function ToolsIndexPage() {
  return (
    <div className="min-h-screen">
      <SiteNav />
      <main className="mx-auto mt-6 max-w-[1240px] px-3 pb-24 sm:px-6">
        <div className="rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3">
        <div className="rounded-[28px] bg-well p-3 sm:p-4">
        <Hero>
          <h1 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[42px]">Free tracking &amp; consent tools</h1>
          <p className="mt-3 max-w-lg text-[16px] text-white/85">No signup. Paste a URL and get a report in about 20 seconds.</p>
        </Hero>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {TOOL_PAGES.map((t) => (
            <li key={t.slug}>
              <a
                href={`/tools/${t.slug}`}
                className="block h-full rounded-[18px] bg-surface px-5 py-5 transition-transform hover:-translate-y-0.5"
              >
                <p className="text-[17px] font-semibold text-ink-primary">{t.title}</p>
                <p className="mt-1 text-[13px] text-ink-secondary">{t.metaDescription}</p>
              </a>
            </li>
          ))}
        </ul>
        </div>
        </div>
      </main>
    </div>
  );
}
