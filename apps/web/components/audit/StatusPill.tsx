import {
  AlertTriangle,
  CheckCircle2,
  OctagonAlert,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

export type PillVariant =
  | "HEALTHY"
  | "LEAK"
  | "MISSING"
  | "WARNING"
  | "DUPLICATE"
  | "WAF BLOCKED"
  | "OOS"
  | "HEALED";

const STYLES: Record<
  PillVariant,
  { bg: string; text: string; border: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  HEALTHY: {
    bg: "bg-status-healthy-bg",
    text: "text-status-healthy",
    border: "border-emerald-200",
    Icon: CheckCircle2,
  },
  LEAK: {
    bg: "bg-status-critical-bg",
    text: "text-status-critical",
    border: "border-red-200",
    Icon: OctagonAlert,
  },
  MISSING: {
    bg: "bg-status-critical-bg",
    text: "text-status-critical",
    border: "border-red-200",
    Icon: OctagonAlert,
  },
  WARNING: {
    bg: "bg-status-warning-bg",
    text: "text-status-warning",
    border: "border-amber-200",
    Icon: AlertTriangle,
  },
  DUPLICATE: {
    bg: "bg-status-warning-bg",
    text: "text-status-warning",
    border: "border-amber-200",
    Icon: AlertTriangle,
  },
  "WAF BLOCKED": {
    bg: "bg-status-warning-bg",
    text: "text-status-warning",
    border: "border-amber-200",
    Icon: ShieldAlert,
  },
  OOS: {
    bg: "bg-status-warning-bg",
    text: "text-status-warning",
    border: "border-amber-200",
    Icon: AlertTriangle,
  },
  HEALED: {
    bg: "bg-blue-50",
    text: "text-status-info",
    border: "border-blue-200",
    Icon: Sparkles,
  },
};

export function StatusPill({
  variant,
  label,
}: {
  variant: PillVariant;
  label?: string;
}) {
  const { bg, text, border, Icon } = STYLES[variant];
  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 rounded-[14px] border px-2 text-[11px] font-semibold tracking-[0.06em] uppercase ${bg} ${text} ${border}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label ?? variant}</span>
    </span>
  );
}
