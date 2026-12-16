import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-ink-primary">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-ink-secondary">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[8px] border border-border-hairline bg-surface ${className}`}>
      {title && <h2 className="border-b border-border-hairline px-5 py-3 text-[13px] font-semibold text-ink-primary">{title}</h2>}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-[8px] border border-dashed border-border-strong bg-surface px-6 py-12 text-center">
      <p className="text-[15px] font-semibold text-ink-primary">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-[13px] text-ink-secondary">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const SEVERITY: Record<string, string> = {
  critical: "bg-status-critical-bg text-status-critical border-red-200",
  warning: "bg-status-warning-bg text-status-warning border-amber-200",
  open: "bg-status-critical-bg text-status-critical border-red-200",
  muted: "bg-subtle text-ink-secondary border-border-hairline",
  resolved: "bg-status-healthy-bg text-status-healthy border-emerald-200",
  passed: "bg-status-healthy-bg text-status-healthy border-emerald-200",
  failed: "bg-status-critical-bg text-status-critical border-red-200",
};

export function Badge({ value, tone }: { value: string; tone?: string }) {
  const cls = SEVERITY[tone ?? value] ?? "bg-subtle text-ink-secondary border-border-hairline";
  return (
    <span className={`inline-flex rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold tracking-[0.04em] uppercase ${cls}`}>
      {value.replace(/_/g, " ")}
    </span>
  );
}

export const inputClass =
  "w-full rounded-[6px] border border-border-strong bg-surface px-3 py-2 text-[14px] outline-none focus:border-ink-primary";
export const primaryButton =
  "inline-flex items-center justify-center rounded-[6px] bg-ink-primary px-4 py-2 text-[13px] font-medium text-canvas disabled:opacity-60";
export const secondaryButton =
  "inline-flex items-center justify-center rounded-[6px] border border-border-strong bg-surface px-3.5 py-2 text-[13px] font-medium text-ink-primary hover:bg-subtle";
