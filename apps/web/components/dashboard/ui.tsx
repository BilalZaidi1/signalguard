import type { ReactNode } from "react";

/* ---------- Brand ---------- */

/** Round forest-green badge with three signal bars: the SignalGuard mark. */
export function LogoMark({ size = 44 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-forest text-white shadow-[inset_0_-2px_0_rgb(0_0_0/0.12)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none">
        <rect x="3" y="11" width="4.5" height="9" rx="2.25" fill="currentColor" opacity="0.65" />
        <rect x="9.75" y="6.5" width="4.5" height="13.5" rx="2.25" fill="currentColor" opacity="0.85" />
        <rect x="16.5" y="3" width="4.5" height="17" rx="2.25" fill="currentColor" />
      </svg>
    </span>
  );
}

/** Soft abstract shapes for hero cards (purely decorative). */
export function HeroShapes({ className = "" }: { className?: string }) {
  return (
    <svg className={`pointer-events-none select-none ${className}`} viewBox="0 0 260 200" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="hs-pink" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#ffd1ea" />
          <stop offset="55%" stopColor="#f06fb3" />
          <stop offset="100%" stopColor="#c43a86" />
        </radialGradient>
        <linearGradient id="hs-mint" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#b8f5dc" />
          <stop offset="100%" stopColor="#3cc49a" />
        </linearGradient>
        <linearGradient id="hs-ice" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e6fbff" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#7fd3e6" stopOpacity="0.75" />
        </linearGradient>
      </defs>
      <circle cx="160" cy="78" r="58" fill="url(#hs-pink)" />
      <circle cx="160" cy="78" r="20" fill="#b2347a" opacity="0.35" />
      <path d="M196 150c18-30 52-34 50-6-2 26-34 34-28 4" stroke="url(#hs-mint)" strokeWidth="22" strokeLinecap="round" />
      <rect x="54" y="92" width="62" height="78" rx="18" transform="rotate(-18 85 131)" fill="url(#hs-ice)" />
    </svg>
  );
}

/* ---------- Layout primitives ---------- */

export function PageHeader({ title, subtitle, eyebrow, actions }: { title: string; subtitle?: ReactNode; eyebrow?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="text-[14px] text-ink-secondary">{eyebrow}</p>}
        <h1 className="truncate text-[30px] leading-tight font-semibold tracking-[-0.02em] text-ink-primary sm:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[14px] text-ink-secondary">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

/** Forest-green hero card. */
export function Hero({
  children,
  shapes = true,
  shapesClassName = "-right-6 -bottom-6 h-[220px] w-[280px] sm:block",
  className = "",
}: {
  children: ReactNode;
  shapes?: boolean;
  shapesClassName?: string;
  className?: string;
}) {
  return (
    <section className={`relative overflow-hidden rounded-[var(--radius-tile)] bg-forest px-6 py-7 text-white sm:px-8 ${className}`}>
      {shapes && <HeroShapes className={`absolute hidden ${shapesClassName}`} />}
      <div className="relative">{children}</div>
    </section>
  );
}

/** Light-grey well that groups cards, like the "Active courses" panel. */
export function Panel({
  title,
  count,
  action,
  children,
  className = "",
}: {
  title?: string;
  count?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-[var(--radius-tile)] bg-well p-3 sm:p-4 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3 px-1">
          <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink-primary">
            {title}
            {count !== undefined && (
              <span className="rounded-full bg-sage px-2.5 py-0.5 text-[12px] font-medium text-white">{count}</span>
            )}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** White rounded card. */
export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[18px] bg-surface p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-[16px] font-semibold text-ink-primary">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function ViewAll({ href, label = "View all" }: { href: string; label?: string }) {
  return (
    <a href={href} className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-tertiary hover:text-ink-primary">
      {label}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
    </a>
  );
}

/* ---------- Data display ---------- */

type TileColor = "mustard" | "sky" | "violet" | "forest" | "coral";
const TILE_BG: Record<TileColor, string> = {
  mustard: "bg-mustard",
  sky: "bg-sky",
  violet: "bg-violet",
  forest: "bg-forest",
  coral: "bg-coral",
};

/** Bold coloured stat tile: icon + label, big number with a pill, caption. */
export function StatTile({
  color,
  icon,
  label,
  value,
  pill,
  caption,
  href,
}: {
  color: TileColor;
  icon: ReactNode;
  label: string;
  value: ReactNode;
  pill?: ReactNode;
  caption: ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <p className="flex items-center gap-2 text-[16px] font-semibold">
        <span className="opacity-95">{icon}</span>
        {label}
      </p>
      <div className="mt-6 flex items-center gap-2.5">
        <span className="text-[34px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{value}</span>
        {pill && <span className="rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold text-ink-primary">{pill}</span>}
      </div>
      <p className="mt-2 text-[13px] text-white/85">{caption}</p>
    </>
  );
  const cls = `block rounded-[var(--radius-tile)] p-5 text-white transition-transform ${TILE_BG[color]} ${href ? "hover:-translate-y-0.5" : ""}`;
  return href ? <a href={href} className={cls}>{body}</a> : <div className={cls}>{body}</div>;
}

export function ProgressBar({ value, tone = "forest", track = "bg-subtle" }: { value: number; tone?: "forest" | "mustard" | "coral" | "white"; track?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  const fill = { forest: "bg-forest", mustard: "bg-mustard", coral: "bg-coral", white: "bg-white" }[tone];
  return (
    <div className={`h-[7px] w-full overflow-hidden rounded-full ${track}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${fill}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Three-segment bar, like the video's homework progress. */
export function SegmentedBar({ segments, filled, tone = "forest" }: { segments: number; filled: number; tone?: "forest" | "coral" | "mustard" }) {
  const fill = { forest: "bg-forest", coral: "bg-coral", mustard: "bg-mustard" }[tone];
  return (
    <div className="flex gap-1.5" aria-hidden="true">
      {Array.from({ length: segments }, (_, i) => (
        <span key={i} className={`h-[6px] flex-1 rounded-full ${i < filled ? fill : "bg-border-hairline"}`} />
      ))}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-[18px] border-2 border-dashed border-border-strong bg-surface/70 px-6 py-12 text-center">
      <p className="text-[17px] font-semibold text-ink-primary">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-[14px] text-ink-secondary">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const SEVERITY: Record<string, string> = {
  critical: "bg-status-critical-bg text-status-critical",
  warning: "bg-status-warning-bg text-status-warning",
  open: "bg-status-critical-bg text-status-critical",
  muted: "bg-subtle text-ink-secondary",
  resolved: "bg-status-healthy-bg text-status-healthy",
  passed: "bg-status-healthy-bg text-status-healthy",
  failed: "bg-status-critical-bg text-status-critical",
  paused: "bg-subtle text-ink-secondary",
  active: "bg-status-healthy-bg text-status-healthy",
  queued: "bg-sky/15 text-sky",
  running: "bg-sky/15 text-sky",
  waf_blocked: "bg-violet/15 text-violet",
  blocked_oos: "bg-mustard/25 text-ink-primary",
  transient_recovered: "bg-status-healthy-bg text-status-healthy",
  error: "bg-status-warning-bg text-status-warning",
  confirming: "bg-status-warning-bg text-status-warning",
  owner: "bg-forest text-white",
  admin: "bg-sky/15 text-sky",
  member: "bg-subtle text-ink-secondary",
};

const BADGE_LABELS: Record<string, string> = {
  waf_blocked: "Bot wall",
  blocked_oos: "Out of stock",
  transient_recovered: "Recovered",
  confirming: "Confirming",
};

export function Badge({ value, tone }: { value: string; tone?: string }) {
  const cls = SEVERITY[tone ?? value] ?? "bg-subtle text-ink-secondary";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold capitalize ${cls}`}>
      {BADGE_LABELS[value] ?? value.replace(/_/g, " ")}
    </span>
  );
}

export function ArrowUpRight({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M7 17 17 7M8 7h9v9" />
    </svg>
  );
}

/* ---------- Form controls ---------- */

export const inputClass =
  "w-full rounded-full border border-border-hairline bg-surface px-4 py-2.5 text-[14px] outline-none transition-shadow placeholder:text-ink-tertiary focus:border-forest focus:ring-4 focus:ring-forest/10";
export const textareaClass =
  "w-full rounded-[16px] border border-border-hairline bg-surface px-4 py-3 text-[14px] outline-none transition-shadow placeholder:text-ink-tertiary focus:border-forest focus:ring-4 focus:ring-forest/10";
export const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-full bg-forest px-5 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-forest-deep disabled:opacity-60";
export const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-full border border-border-hairline bg-surface px-4 py-2 text-[14px] font-medium text-ink-primary transition-colors hover:bg-subtle";
export const whiteButton =
  "inline-flex items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-[14px] font-medium text-ink-primary shadow-[0_1px_2px_rgb(0_0_0/0.08)] transition-transform hover:-translate-y-0.5";

/** The light sheet that holds a page's content inside the app frame. */
export function Sheet({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[var(--radius-panel)] bg-[#f8f8f6] p-3 sm:p-4 ${className}`}>{children}</div>;
}
