"use client";

import { usePathname } from "next/navigation";
import { CreditCard, LayoutGrid, LifeBuoy, LogOut, Settings, ShieldAlert, ScanSearch, Users } from "lucide-react";
import { LogoMark } from "./ui";

const MAIN = [
  { href: "/dashboard", label: "Fleet overview", icon: LayoutGrid, exact: true },
  { href: "/dashboard/audit", label: "Audit", icon: ScanSearch },
  { href: "/dashboard/incidents", label: "Incidents", icon: ShieldAlert },
];
const ACCOUNT = [
  { href: "/dashboard/team", label: "Team", icon: Users },
  { href: "/dashboard/billing", label: "Billing", icon: CreditCard },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

function RailLink({ href, label, Icon, active, badge }: { href: string; label: string; Icon: typeof LayoutGrid; active: boolean; badge?: number }) {
  return (
    <a
      href={href}
      title={label}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={`group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors md:h-11 md:w-11 ${
        active ? "bg-sage-soft text-forest" : "text-ink-secondary hover:bg-subtle hover:text-ink-primary"
      }`}
    >
      <Icon className="h-[21px] w-[21px]" strokeWidth={active ? 2.2 : 1.7} />
      {badge ? (
        <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[10px] font-semibold text-white">
          {badge > 9 ? "9+" : badge}
        </span>
      ) : null}
      <span className="pointer-events-none absolute left-14 z-20 hidden rounded-full bg-forest px-2.5 py-1 text-[12px] whitespace-nowrap text-white group-hover:block">
        {label}
      </span>
    </a>
  );
}

export function NavRail({ initials, openIncidents }: { initials: string; openIncidents: number }) {
  const path = usePathname();
  const isActive = (href: string, exact?: boolean) => (exact ? path === href || path.startsWith("/dashboard/domains") : path.startsWith(href));

  return (
    <nav
      aria-label="Dashboard"
      className="sticky top-0 z-30 flex shrink-0 items-center gap-2 overflow-x-auto border-b border-border-hairline bg-frame px-3 py-2 md:h-dvh md:w-[76px] md:flex-col md:overflow-x-visible md:overflow-y-auto md:border-r md:border-b-0 md:px-0 md:py-5"
    >
      <a href="/dashboard" aria-label="SignalGuard home" className="hidden shrink-0 md:mb-3 md:block">
        <LogoMark size={46} />
      </a>
      <div className="flex gap-1.5 md:flex-col md:border-b md:border-border-hairline md:pb-3">
        {MAIN.map((n) => (
          <RailLink key={n.href} href={n.href} label={n.label} Icon={n.icon} active={isActive(n.href, n.exact)} badge={n.href.endsWith("incidents") ? openIncidents : undefined} />
        ))}
      </div>
      <div className="flex gap-1.5 md:flex-col">
        {ACCOUNT.map((n) => (
          <RailLink key={n.href} href={n.href} label={n.label} Icon={n.icon} active={isActive(n.href)} />
        ))}
      </div>
      <div className="ml-auto flex items-center gap-1.5 md:mt-auto md:ml-0 md:flex-col">
        <a
          href="/help"
          target="_blank"
          rel="noopener"
          title="Help center (opens in a new tab)"
          aria-label="Help center (opens in a new tab)"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-subtle hover:text-ink-primary md:h-11 md:w-11"
        >
          <LifeBuoy className="h-[20px] w-[20px]" strokeWidth={1.7} />
        </a>
        <form action="/auth/signout" method="post">
          <button title="Sign out" aria-label="Sign out" className="flex h-10 w-10 shrink-0 items-center md:h-11 md:w-11 justify-center rounded-full text-ink-secondary hover:bg-subtle hover:text-ink-primary">
            <LogOut className="h-[20px] w-[20px]" strokeWidth={1.7} />
          </button>
        </form>
        <span className="hidden h-11 w-11 items-center justify-center rounded-full bg-sage-soft text-[14px] font-semibold text-forest md:flex" aria-hidden="true">
          {initials}
        </span>
      </div>
    </nav>
  );
}
