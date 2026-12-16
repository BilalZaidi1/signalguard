"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { SuggestedAssertion } from "@signalguard/core";
import { saveJourney } from "@/app/dashboard/actions";
import { Badge, inputClass, primaryButton, secondaryButton } from "./ui";

interface CompiledStep {
  order: number;
  natural_desc: string;
  action: "click" | "fill" | "select" | "wait" | "navigate";
  primary_selector: string;
  fallback_selector: string;
  input_value: string | null;
  confidence: "high" | "medium" | "low";
}
interface CapturedEvent {
  vendor: string;
  tag_id: string;
  event_name: string;
  value: number | null;
  currency: string | null;
  event_id: string | null;
}
interface CalibrationResponse {
  status: "ok" | "step_failed" | "waf_blocked" | "error";
  compiled_steps: CompiledStep[];
  step_events: Record<string, CapturedEvent[]>;
  failed_step: { order: number; instruction: string; reason: string } | null;
  suggested_assertions: SuggestedAssertion[];
  duration_ms: number;
  error?: { message: string };
}

const TEMPLATES: Record<string, string[]> = {
  "Shopify checkout": ["Click Accept all on the cookie banner", "Click the Add to cart button", "Open the cart", "Click the Checkout button"],
  "Lead form": ["Click Accept all on the cookie banner", "Fill the email field with qa+signalguard@example.com", "Click the Submit button"],
};

const VENDOR_LABEL: Record<string, string> = { ga4: "GA4", google_ads: "Google Ads", meta_pixel: "Meta", tiktok_pixel: "TikTok" };

export function JourneyBuilder({ domainId, hostname }: { domainId: string; hostname: string }) {
  const router = useRouter();
  const [name, setName] = useState("Checkout funnel");
  const [startUrl, setStartUrl] = useState(`https://${hostname}/`);
  const [steps, setSteps] = useState<string[]>(TEMPLATES["Shopify checkout"]!);
  const [schedule, setSchedule] = useState("daily_06");
  const [region, setRegion] = useState("eu");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CalibrationResponse | null>(null);
  const [error, setError] = useState("");
  const [enabled, setEnabled] = useState<boolean[]>([]);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSave] = useTransition();

  const updateStep = (i: number, v: string) => setSteps((s) => s.map((x, j) => (j === i ? v : x)));
  const invalidate = () => {
    setResult(null);
    setSaveMsg(null);
  };

  async function calibrate() {
    setRunning(true);
    setError("");
    invalidate();
    try {
      const res = await fetch("/api/v1/journeys/calibrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain_id: domainId, start_url: startUrl, instructions: steps.filter((s) => s.trim()) }),
      });
      const data = (await res.json()) as CalibrationResponse;
      if (!res.ok) {
        setError(data.error?.message ?? `Calibration failed (HTTP ${res.status}).`);
      } else {
        setResult(data);
        setEnabled(data.suggested_assertions.map(() => true));
      }
    } catch {
      setError("Network error while calibrating.");
    } finally {
      setRunning(false);
    }
  }

  function save() {
    if (!result) return;
    const assertions = result.suggested_assertions
      .filter((_, i) => enabled[i])
      .map(({ reason: _r, observed_count: _o, ...a }) => a);
    const draft = {
      domain_id: domainId,
      name,
      start_url: startUrl,
      proxy_region: region,
      schedule_preset: schedule,
      steps: result.compiled_steps.map(({ confidence: _c, ...s }) => s),
      assertions,
    };
    startSave(async () => {
      const r = await saveJourney(JSON.stringify(draft));
      setSaveMsg({ ok: r.ok, text: r.message });
      if (r.ok) router.push(`/dashboard/domains/${domainId}`);
    });
  }

  const canSave = result?.status === "ok" && enabled.some(Boolean) && !saving;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* Left: plain-English definition */}
      <section className="space-y-5 rounded-[18px] border border-border-hairline bg-surface p-5">
        <div>
          <label className="mb-1.5 block text-[13px] font-medium" htmlFor="j-name">Journey name</label>
          <input id="j-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="mb-1.5 block text-[13px] font-medium" htmlFor="j-url">Start URL</label>
          <input id="j-url" value={startUrl} onChange={(e) => { setStartUrl(e.target.value); invalidate(); }} className={`${inputClass} font-mono text-[13px]`} />
          <p className="mt-1 text-[12px] text-ink-tertiary">Usually an in-stock product page on {hostname}.</p>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-medium">Steps, in plain English</span>
            <div className="flex gap-1">
              {Object.keys(TEMPLATES).map((t) => (
                <button key={t} type="button" onClick={() => { setSteps(TEMPLATES[t]!); invalidate(); }} className="rounded-[14px] px-2 py-1 text-[12px] text-ink-secondary hover:bg-subtle">
                  {t}
                </button>
              ))}
            </div>
          </div>
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-right font-mono text-[12px] text-ink-tertiary">{i + 1}</span>
                <input aria-label={`Step ${i + 1}`} value={s} onChange={(e) => { updateStep(i, e.target.value); invalidate(); }} className={inputClass} />
                <button type="button" aria-label={`Remove step ${i + 1}`} onClick={() => { setSteps((x) => x.filter((_, j) => j !== i)); invalidate(); }} className="px-1 text-[16px] text-ink-tertiary hover:text-status-critical">×</button>
              </li>
            ))}
          </ol>
          {steps.length < 6 && (
            <button type="button" onClick={() => { setSteps((x) => [...x, ""]); invalidate(); }} className="mt-2 text-[13px] font-medium text-ink-secondary hover:text-ink-primary">
              + Add step
            </button>
          )}
          <p className="mt-2 text-[12px] text-ink-tertiary">Start with the cookie-banner click so later steps run with consent. Journeys stop before payment.</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-[13px] font-medium" htmlFor="j-sched">Schedule (UTC)</label>
            <select id="j-sched" value={schedule} onChange={(e) => setSchedule(e.target.value)} className={inputClass}>
              <option value="daily_06">Daily, 06:00</option>
              <option value="every_12h">Every 12 hours</option>
              <option value="every_6h">Every 6 hours</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium" htmlFor="j-region">Browser region</label>
            <select id="j-region" value={region} onChange={(e) => setRegion(e.target.value)} className={inputClass}>
              <option value="eu">EU</option>
              <option value="uk">UK</option>
              <option value="us">US</option>
            </select>
          </div>
        </div>

        <button type="button" onClick={calibrate} disabled={running || steps.filter((s) => s.trim()).length === 0} className={`${primaryButton} w-full`}>
          {running ? "Running in a real browser… (about 30 seconds)" : result ? "Re-run calibration" : "Run calibration"}
        </button>
        {error && <p role="alert" className="text-[13px] text-status-critical">{error}</p>}
      </section>

      {/* Right: calibration canvas */}
      <section className="space-y-4">
        {!result && !running && (
          <div className="rounded-[18px] border border-dashed border-border-strong bg-surface px-6 py-16 text-center">
            <p className="text-[15px] font-semibold">Calibration canvas</p>
            <p className="mx-auto mt-2 max-w-md text-[13px] text-ink-secondary">
              We open {hostname} in a clean browser, turn each step into a precise click, and record every pixel and analytics hit. You then choose which of them must keep firing.
            </p>
          </div>
        )}
        {running && (
          <div className="rounded-[18px] border border-border-hairline bg-surface px-6 py-16 text-center text-[13px] text-ink-secondary">
            Launching browser · compiling steps · recording tracking hits…
          </div>
        )}

        {result && (
          <>
            {result.status !== "ok" && result.failed_step && (
              <div role="alert" className="rounded-[18px] border border-red-200 bg-status-critical-bg px-5 py-4 text-[13px] text-status-critical">
                <p className="font-semibold">
                  {result.status === "waf_blocked" ? "Blocked by a bot challenge" : `Step ${result.failed_step.order} failed: “${result.failed_step.instruction}”`}
                </p>
                <p className="mt-1">{result.failed_step.reason} Edit the step wording and re-run.</p>
              </div>
            )}

            <div className="rounded-[18px] border border-border-hairline bg-surface">
              <h2 className="border-b border-border-hairline px-5 py-3 text-[13px] font-semibold">
                Steps and tracking captured <span className="font-normal text-ink-tertiary">· {(result.duration_ms / 1000).toFixed(1)}s</span>
              </h2>
              <ol className="divide-y divide-border-hairline">
                {[0, ...result.compiled_steps.map((s) => s.order)].map((order) => {
                  const step = result.compiled_steps.find((s) => s.order === order);
                  const events = result.step_events[String(order)] ?? [];
                  return (
                    <li key={order} className="px-5 py-3">
                      <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        <span className="font-mono text-ink-tertiary">{order}</span>
                        <span className="font-medium">{step ? step.natural_desc : "Page load, before any consent"}</span>
                        {step && <Badge value={step.confidence} tone={step.confidence === "low" ? "warning" : "muted"} />}
                      </div>
                      {step && (
                        <p className="mt-1 truncate font-mono text-[12px] text-ink-tertiary">
                          {step.action} {step.action === "navigate" ? step.input_value : step.primary_selector}
                          {step.action === "fill" && step.input_value ? ` ← "${step.input_value}"` : ""}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {events.length === 0 ? (
                          <span className={`text-[12px] ${order === 0 ? "text-status-healthy" : "text-ink-tertiary"}`}>
                            {order === 0 ? "No tracking before consent ✓" : "No tracking hits"}
                          </span>
                        ) : (
                          events.map((e, i) => (
                            <span key={i} className={`rounded-[14px] border px-2 py-0.5 font-mono text-[11px] ${order === 0 ? "border-red-200 bg-status-critical-bg text-status-critical" : "border-border-hairline bg-subtle text-ink-primary"}`}>
                              {VENDOR_LABEL[e.vendor] ?? e.vendor} · {e.event_name}
                              {e.value != null ? ` · ${e.value}` : ""}{e.currency ? ` ${e.currency}` : ""}{e.event_id ? " · eid" : ""}
                            </span>
                          ))
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            {result.status === "ok" && (
              <div className="rounded-[18px] border border-border-hairline bg-surface">
                <h2 className="border-b border-border-hairline px-5 py-3 text-[13px] font-semibold">Checks to run on every scheduled run</h2>
                <ul className="divide-y divide-border-hairline">
                  {result.suggested_assertions.map((a, i) => (
                    <li key={i} className="flex items-start gap-3 px-5 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Check ${i + 1}`}
                        checked={enabled[i] ?? false}
                        onChange={(e) => setEnabled((x) => x.map((v, j) => (j === i ? e.target.checked : v)))}
                        className="mt-1"
                      />
                      <div className="min-w-0 text-[13px]">
                        <p className="font-medium">
                          {a.forbidden ? "Must NOT fire before consent: " : `Step ${a.step_order} must fire: `}
                          {VENDOR_LABEL[a.vendor] ?? a.vendor} {a.event_name}
                          {a.tag_id !== "*" && <span className="font-mono font-normal text-ink-tertiary"> ({a.tag_id})</span>}
                        </p>
                        {a.required_params.length > 0 && (
                          <p className="text-[12px] text-ink-secondary">Required: {a.required_params.map((p) => p.key).join(", ")}</p>
                        )}
                        <p className={`text-[12px] ${a.forbidden && a.observed_count > 0 ? "text-status-critical" : "text-ink-tertiary"}`}>{a.reason}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center gap-3 border-t border-border-hairline px-5 py-4">
                  <button type="button" onClick={save} disabled={!canSave} className={primaryButton}>
                    {saving ? "Saving…" : "Save journey & start monitoring"}
                  </button>
                  <button type="button" onClick={calibrate} disabled={running} className={secondaryButton}>Re-run</button>
                  {saveMsg && <p className={`text-[13px] ${saveMsg.ok ? "text-status-healthy" : "text-status-critical"}`}>{saveMsg.text}</p>}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
