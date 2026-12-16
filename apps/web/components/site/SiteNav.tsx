import { LogoMark } from "@/components/dashboard/ui";

export function SiteNav() {
  return (
    <div className="px-3 pt-4 sm:px-6">
      <nav className="mx-auto flex h-16 max-w-[1240px] items-center justify-between rounded-full bg-frame py-2 pr-2 pl-2.5 shadow-[0_8px_30px_-18px_rgb(0_0_0/0.25)]">
        <a href="/" className="flex items-center gap-2.5 text-[17px] font-semibold tracking-tight">
          <LogoMark size={44} />
          <span>SignalGuard</span>
        </a>
        <div className="flex items-center gap-1 text-[14px] font-medium text-ink-secondary sm:gap-2">
          <a href="/tools" className="hidden rounded-full px-3.5 py-2 hover:bg-subtle hover:text-ink-primary sm:inline-flex">Free tools</a>
          <a href="/#pricing" className="hidden rounded-full px-3.5 py-2 hover:bg-subtle hover:text-ink-primary sm:inline-flex">Pricing</a>
          <a href="/dashboard" className="rounded-full bg-forest px-5 py-2.5 text-white hover:bg-forest-deep">Sign in</a>
        </div>
      </nav>
    </div>
  );
}
