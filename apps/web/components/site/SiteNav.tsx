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

export function SiteNav() {
  return (
    <nav className="mx-auto flex h-16 max-w-[1120px] items-center justify-between border-b border-border-hairline px-4 sm:px-6">
      <a href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
        <SignalGuardMark />
        <span>SignalGuard</span>
      </a>
      <div className="flex items-center gap-5 text-[13px] font-medium text-ink-secondary">
        <a href="/tools" className="hover:text-ink-primary">
          Free Tools
        </a>
        <a href="/#pricing" className="hover:text-ink-primary">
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
  );
}
