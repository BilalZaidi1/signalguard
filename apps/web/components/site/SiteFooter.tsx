import { LogoMark } from "@/components/dashboard/ui";
import { TOOL_PAGES } from "@/lib/tools";

export function SiteFooter() {
  return (
    <footer className="border-t border-border-hairline bg-frame">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <a href="/" className="flex items-center gap-2.5 text-[18px] font-semibold tracking-tight">
            <LogoMark size={36} />
            SignalGuard
          </a>
          <p className="mt-4 max-w-xs text-[14px] leading-relaxed text-ink-secondary">
            Zero-install monitoring for ad pixels, analytics and cookie consent on e-commerce stores.
          </p>
        </div>
        <div>
          <p className="text-[13px] font-semibold tracking-wide text-ink-tertiary uppercase">Product</p>
          <ul className="mt-4 space-y-2.5 text-[15px]">
            <li><a href="/#how-it-works" className="hover:text-forest">How it works</a></li>
            <li><a href="/#pricing" className="hover:text-forest">Pricing</a></li>
            <li><a href="/help" className="hover:text-forest">Help center</a></li>
            <li><a href="/changelog" className="hover:text-forest">Changelog</a></li>
            <li><a href="/dashboard" className="hover:text-forest">Sign in</a></li>
          </ul>
        </div>
        <div>
          <p className="text-[13px] font-semibold tracking-wide text-ink-tertiary uppercase">Free tools</p>
          <ul className="mt-4 space-y-2.5 text-[15px]">
            {TOOL_PAGES.map((t) => (
              <li key={t.slug}><a href={`/tools/${t.slug}`} className="hover:text-forest">{t.title}</a></li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-[13px] font-semibold tracking-wide text-ink-tertiary uppercase">Legal</p>
          <ul className="mt-4 space-y-2.5 text-[15px]">
            <li><a href="/terms" className="hover:text-forest">Terms of Service</a></li>
            <li><a href="/privacy" className="hover:text-forest">Privacy Policy</a></li>
            <li><a href="/refunds" className="hover:text-forest">Refund Policy</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border-hairline">
        <p className="mx-auto max-w-[1200px] px-5 py-6 text-[13px] text-ink-tertiary sm:px-8">© {new Date().getFullYear()} SignalGuard</p>
      </div>
    </footer>
  );
}
