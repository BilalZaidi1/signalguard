import { HomepageScanner } from "@/components/audit/HomepageScanner";

function SignalGuardMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="4" stroke="#09090B" strokeWidth="1.75" />
      <rect x="6" y="7" width="2.5" height="10" stroke="#09090B" strokeWidth="1.25" />
      <rect x="10.75" y="7" width="2.5" height="10" fill="#A1A1AA" />
      <rect x="15.5" y="7" width="2.5" height="10" fill="#09090B" />
    </svg>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>;
}) {
  const { url } = await searchParams;

  return (
    <div className="min-h-screen bg-canvas">
      <nav className="mx-auto flex h-16 max-w-[1120px] items-center justify-between border-b border-border-hairline px-4 sm:px-6">
        <a href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
          <SignalGuardMark />
          <span>SignalGuard</span>
        </a>
        <div className="flex items-center gap-5 text-[13px] font-medium text-ink-secondary">
          <a href="#pricing" className="hover:text-ink-primary">
            Pricing
          </a>
          <a
            href="/dashboard"
            className="rounded-[6px] border border-border-strong bg-surface px-3.5 py-1.5 text-ink-primary hover:bg-subtle"
          >
            Sign In
          </a>
        </div>
      </nav>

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
