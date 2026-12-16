import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteNav } from "@/components/site/SiteNav";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/legal";

/** Plain, readable long-form layout for Terms, Privacy and Refunds. */
export function LegalPage({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-frame">
      <SiteNav />
      <main className="mx-auto max-w-[760px] px-5 pt-14 pb-24 sm:px-8">
        <p className="text-[14px] font-semibold tracking-wide text-forest uppercase">Legal</p>
        <h1 className="mt-3 text-[38px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[48px]">{title}</h1>
        <p className="mt-3 text-[14px] text-ink-tertiary">Last updated {LEGAL_UPDATED}</p>
        <div className="mt-6 text-[17px] leading-relaxed text-ink-secondary">{intro}</div>
        <div className="legal mt-10 space-y-8 text-[16px] leading-relaxed text-ink-secondary [&_h2]:mb-3 [&_h2]:text-[22px] [&_h2]:font-semibold [&_h2]:tracking-[-0.01em] [&_h2]:text-ink-primary [&_li]:mt-1.5 [&_strong]:text-ink-primary [&_ul]:list-disc [&_ul]:pl-6 [&_a]:text-forest [&_a]:underline">
          {children}
        </div>
        <nav className="mt-14 flex flex-wrap gap-4 border-t border-border-hairline pt-6 text-[14px] font-medium">
          <a className="hover:text-forest" href="/terms">Terms of Service</a>
          <a className="hover:text-forest" href="/privacy">Privacy Policy</a>
          <a className="hover:text-forest" href="/refunds">Refund Policy</a>
        </nav>
      </main>
      <SiteFooter />
    </div>
  );
}

export function ContactLine() {
  return SUPPORT_EMAIL ? (
    <>
      email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
    </>
  ) : (
    <>reply to any email you've received from SignalGuard</>
  );
}
