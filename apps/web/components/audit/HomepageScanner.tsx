"use client";

import { useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Loader2, AlertCircle } from "lucide-react";
import { Turnstile, TURNSTILE_SITE_KEY } from "./Turnstile";

interface PhaseState {
  step: number;
  label: string;
  done: boolean;
  elapsedMs?: number;
  meta?: string;
}

const INITIAL_PHASES: PhaseState[] = [
  { step: 1, label: "Launching isolated headless browser", done: false },
  { step: 2, label: "Inspecting Pre-Consent network requests & cookies", done: false },
  { step: 3, label: "Detecting CMP banner & executing Reject All", done: false },
  { step: 4, label: "Executing Accept All & reading window.dataLayer", done: false },
  { step: 5, label: "Decoding Consent Mode v2 (gcs/gcd) & scoring health", done: false },
];

export function HomepageScanner({
  initialUrl = "",
  mode = "public",
}: {
  initialUrl?: string;
  /** "app" runs the audit for the signed-in workspace and opens the report inside the dashboard. */
  mode?: "public" | "app";
}) {
  const inApp = mode === "app";
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const [url, setUrl] = useState(initialUrl);
  const [region, setRegion] = useState<"eu" | "us">("eu");
  const [running, setRunning] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [phases, setPhases] = useState<PhaseState[]>(INITIAL_PHASES);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const handleToken = useCallback((t: string) => setTurnstileToken(t), []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim() || running) return;
    if (!inApp && TURNSTILE_SITE_KEY && !turnstileToken) {
      setErrorMsg("Please complete the bot check, then run the audit.");
      return;
    }

    setErrorMsg(null);
    setRunning(true);
    setActiveStep(1);
    setPhases(INITIAL_PHASES);

    try {
      const res = await fetch(inApp ? "/api/v1/audits/workspace" : "/api/v1/audits/public", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_url: url.trim(),
          region,
          turnstile_token: turnstileToken,
        }),
      });

      const data = await res.json();
      // Turnstile tokens are single-use: get a fresh one for the next run.
      setTurnstileToken("");
      setTurnstileResetKey((k) => k + 1);
      if (!res.ok) {
        setRunning(false);
        setErrorMsg(data?.error?.message || "Unable to start audit.");
        return;
      }

      const { stream_url, public_slug } = data as {
        stream_url: string;
        public_slug: string;
      };

      const es = new EventSource(stream_url);
      eventSourceRef.current = es;

      es.addEventListener("phase", (evt) => {
        const payload = JSON.parse((evt as MessageEvent).data) as {
          step: number;
          label: string;
          elapsed_ms: number;
          cmp_detected?: string | null;
        };

        setActiveStep(Math.min(5, payload.step + 1));
        setPhases((prev) =>
          prev.map((p) =>
            p.step === payload.step
              ? {
                  ...p,
                  label: payload.label,
                  done: true,
                  elapsedMs: payload.elapsed_ms,
                  meta: payload.cmp_detected ? `Detected: ${payload.cmp_detected}` : p.meta,
                }
              : p
          )
        );
      });

      es.addEventListener("result", () => {
        es.close();
        router.push(inApp ? `/dashboard/audit/${public_slug}` : `/audit/${public_slug}`);
      });

      es.addEventListener("error", (evt) => {
        es.close();
        setRunning(false);
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as { message?: string };
          setErrorMsg(parsed.message || "Site responded too slowly to audit—try again.");
        } catch {
          setErrorMsg("Connection interrupted during scan. Please try again.");
        }
      });
    } catch {
      setRunning(false);
      setErrorMsg("Network error starting audit. Please check your connection.");
    }
  }

  return (
    <div className="w-full max-w-3xl">
      <form onSubmit={handleSubmit} className="w-full">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
          <div className="flex flex-1 items-center rounded-full bg-surface pr-1.5 pl-5 shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-shadow focus-within:ring-4 focus-within:ring-white/40">
            <span className="select-none font-mono text-[13px] text-ink-tertiary">https://</span>
            <input
              type="text"
              value={url.replace(/^https?:\/\//i, "")}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="yourstore.com/products/hero-sku"
              disabled={running}
              aria-label="Website URL to audit"
              className="h-[54px] w-full bg-transparent pl-1 font-mono text-[14px] text-ink-primary placeholder:text-ink-tertiary focus:outline-none disabled:opacity-60"
            />
            <div className="ml-2 flex shrink-0 items-center rounded-full bg-subtle p-1 text-[12px] font-semibold">
              {(["eu", "us"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={running}
                  onClick={() => setRegion(r)}
                  className={`rounded-full px-2.5 py-1 uppercase transition-colors ${
                    region === r
                      ? "bg-forest text-white"
                      : "text-ink-tertiary hover:text-ink-primary"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={running || !url.trim()}
            className="inline-flex h-[56px] shrink-0 items-center justify-center gap-2 rounded-full bg-ink-primary px-7 text-[15px] font-medium text-white transition-opacity hover:opacity-90 focus-visible:ring-4 focus-visible:ring-white/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Auditing…</span>
              </>
            ) : (
              <>
                <span>Run 3-State Audit</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>

        {!inApp && <Turnstile onToken={handleToken} resetKey={turnstileResetKey} />}

        {errorMsg && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-[14px] font-medium text-status-critical"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      {/* 5-Checkpoint Live Telemetry Rail */}
      {running && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="mt-4 rounded-[22px] bg-surface p-5 text-ink-primary"
        >
          <div className="mb-3 flex items-center justify-between border-b border-border-hairline pb-3">
            <span className="text-[14px] font-semibold text-ink-primary">
              Live audit · {region.toUpperCase()} browser
            </span>
            <span className="font-mono text-[12px] text-ink-secondary">20s target</span>
          </div>
          <ol className="space-y-3">
            {phases.map((p) => {
              const isActive = p.step === activeStep && !p.done;
              return (
                <motion.li
                  key={p.step}
                  initial={prefersReduced ? { opacity: 1 } : { opacity: 0.6, y: 4 }}
                  animate={{ opacity: p.done || isActive ? 1 : 0.45, y: 0 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="flex items-center justify-between gap-4 text-[13px]"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        p.done
                          ? "border-transparent bg-forest text-white"
                          : isActive
                            ? "border-transparent bg-mustard text-ink-primary"
                            : "border-border-hairline bg-subtle text-ink-tertiary"
                      }`}
                    >
                      {p.done ? (
                        <Check className="h-3 w-3" />
                      ) : isActive ? (
                        <span className="h-2 w-2 animate-pulse rounded-full bg-ink-primary" />
                      ) : (
                        <span className="font-mono text-[10px]">{p.step}</span>
                      )}
                    </span>
                    <span className={p.done ? "font-medium text-ink-primary" : "text-ink-secondary"}>
                      {p.label}
                    </span>
                    {p.meta && (
                      <span className="rounded-[14px] border border-border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
                        {p.meta}
                      </span>
                    )}
                  </div>
                  {p.elapsedMs !== undefined && (
                    <span className="font-mono text-[12px] text-ink-tertiary tabular-nums">
                      {(p.elapsedMs / 1000).toFixed(1)}s
                    </span>
                  )}
                </motion.li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
