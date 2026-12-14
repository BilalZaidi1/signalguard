"use client";

import { motion, useReducedMotion } from "framer-motion";

export function HealthScoreGauge({ score }: { score: number }) {
  const prefersReduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 90
      ? "var(--color-status-healthy)"
      : clamped >= 60
        ? "var(--color-status-warning)"
        : "var(--color-status-critical)";

  return (
    <div
      className="relative flex h-[88px] w-[88px] shrink-0 items-center justify-center"
      aria-label={`Tracking and consent health score: ${clamped} out of 100`}
    >
      <svg className="h-full w-full -rotate-90" viewBox="0 0 88 88">
        <circle
          cx="44"
          cy="44"
          r={radius}
          fill="none"
          stroke="var(--color-border-hairline)"
          strokeWidth="6"
        />
        <motion.circle
          cx="44"
          cy="44"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="butt"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: prefersReduced ? dashOffset : circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: prefersReduced ? 0.1 : 0.45, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-[26px] leading-none font-bold tracking-[-0.04em] text-ink-primary tabular-nums">
          {clamped}
        </span>
        <span className="mt-0.5 text-[10px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
          /100
        </span>
      </div>
    </div>
  );
}
