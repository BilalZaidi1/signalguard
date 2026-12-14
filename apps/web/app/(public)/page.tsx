import { HomepageScanner } from "@/components/audit/HomepageScanner";
import { SiteNav } from "@/components/site/SiteNav";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>;
}) {
  const { url } = await searchParams;

  return (
    <div className="min-h-screen bg-canvas">
      <SiteNav />

      <main className="mx-auto flex max-w-[1120px] flex-col items-center px-4 pt-20 pb-24 text-center sm:px-6">
        <div className="mb-5 inline-flex items-center gap-2 rounded-[6px] border border-border-hairline bg-surface px-3 py-1 text-[11px] font-semibold tracking-[0.06em] text-ink-secondary uppercase">
          Zero-Install Synthetic Conversion &amp; Consent Guard
        </div>

        <h1 className="max-w-3xl text-[36px] leading-[1.1] font-semibold tracking-[-0.03em] text-ink-primary sm:text-[44px]">
          Catch broken ad pixels and pre-consent leaks before they burn spend.
        </h1>

        <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-secondary">
          Paste any store URL. We test GA4, Meta Pixel, Google Ads, and TikTok across Pre-Consent,
          Reject All, and Accept All in 20 seconds.
        </p>

        <div className="mt-10 flex w-full justify-center text-left">
          <HomepageScanner initialUrl={url ?? ""} />
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12px] text-ink-tertiary">
          <span>Zero code install</span>
          <span>·</span>
          <span>Top 25 CMPs auto-tested</span>
          <span>·</span>
          <span>Shareable 7-day prospect link</span>
        </div>
      </main>
    </div>
  );
}
