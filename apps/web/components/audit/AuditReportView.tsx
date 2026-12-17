"use client";

import { useState } from "react";
import * as Collapsible from "@radix-ui/react-collapsible";
import { motion, useReducedMotion } from "framer-motion";
import {
  BookmarkPlus,
  Check,
  ChevronRight,
  Copy,
  Globe,
  Link2,
  Lock,
  ShieldAlert,
} from "lucide-react";
import type {
  AuditFinding,
  ConsentPhase,
  PhaseResult,
  StoreRegionInference,
  TelemetryEvent,
} from "@signalguard/core";
import { HealthScoreGauge } from "./HealthScoreGauge";
import { StatusPill, type PillVariant } from "./StatusPill";
import { ConsentCodeBadge } from "./ConsentCodeBadge";

export interface PublicAuditPayload {
  audit_id: string;
  public_slug: string;
  target_url: string;
  hostname: string;
  proxy_region: string;
  status: string;
  health_score: number;
  cmp_detected: string | null;
  duration_ms: number;
  created_at: string;
  expires_at: string | null;
  consent_results: {
    pre_consent: PhaseResult;
    reject_all: PhaseResult;
    accept_all: PhaseResult;
  };
  findings: AuditFinding[];
  /** Where the store seems to sell; scores always follow EU/UK consent rules. */
  store_region?: StoreRegionInference;
  ai_fix_preview: {
    unlocked_issue_index: number;
    locked_remaining_count: number;
    executive_impact: string;
    remediation_steps: string[];
    code_or_gtm_snippet: string;
  } | null;
}

function EventRow({
  ev,
  phase,
}: {
  ev: TelemetryEvent;
  phase: ConsentPhase;
}) {
  const [open, setOpen] = useState(false);
  const isLeak =
    (phase === "pre_consent" || phase === "reject_all") &&
    (ev.vendor !== "ga4" ||
      ev.consent_mode_v2?.gcs_decoded?.ad_storage === "granted" ||
      ev.consent_mode_v2?.gcs_decoded?.analytics_storage === "granted");

  return (
    <Collapsible.Root
      open={open}
      onOpenChange={setOpen}
      className={`rounded-[14px] border transition-colors ${
        isLeak
          ? "border-red-200 bg-status-critical-bg/70"
          : "border-border-hairline bg-canvas"
      }`}
    >
      <Collapsible.Trigger className="flex w-full items-start justify-between gap-2 p-3 text-left focus-visible:ring-2 focus-visible:ring-ink-primary focus-visible:outline-none">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-semibold text-ink-primary">
              {ev.vendor.replace("_", " ").toUpperCase()}
            </span>
            <span className="text-ink-tertiary">·</span>
            <span className="font-mono text-[12px] text-ink-primary">{ev.event_name}</span>
            {ev.endpoint_type === "first_party_sgtm" && (
              <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
                sGTM
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-secondary">
            <span>{ev.tag_id}</span>
            {ev.event_id && <span>eid={ev.event_id.slice(0, 12)}</span>}
            {ev.value !== null && (
              <span>
                {ev.currency ?? ""} {ev.value}
              </span>
            )}
          </div>
          {ev.consent_mode_v2 && (
            <div className="mt-2">
              <ConsentCodeBadge consentMode={ev.consent_mode_v2} />
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isLeak && <StatusPill variant="LEAK" />}
          <ChevronRight
            className={`h-4 w-4 text-ink-tertiary transition-transform duration-150 ${
              open ? "rotate-90" : ""
            }`}
          />
        </div>
      </Collapsible.Trigger>

      <Collapsible.Content className="border-t border-border-hairline bg-subtle p-3">
        <div className="text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
          Sanitized Network Payload
        </div>
        <pre className="mt-1.5 max-h-48 overflow-auto font-mono text-[11px] leading-relaxed text-ink-secondary">
          {JSON.stringify(
            { url: ev.request_url_sanitized, params: ev.params },
            null,
            2
          )}
        </pre>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

function PhaseColumn({
  indexLabel,
  title,
  subtitle,
  phaseData,
  delay,
  color,
}: {
  indexLabel: string;
  title: string;
  subtitle: string;
  phaseData: PhaseResult;
  delay: number;
  color: string;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.section
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col rounded-[var(--radius-tile)] bg-surface p-2"
    >
      <div className={`mb-3 rounded-[18px] p-4 text-white ${color}`}>
        <div className="flex items-center justify-between">
          <span className="text-[16px] font-semibold capitalize">{title.toLowerCase()}</span>
          <span className="text-[13px] text-white/80 tabular-nums">{indexLabel}</span>
        </div>
        <div className="mt-4 flex items-center gap-2.5">
          <span className="text-[32px] leading-none font-semibold tabular-nums">{phaseData.events.length}</span>
          <span className="rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold text-ink-primary">hits</span>
        </div>
        <p className="mt-1.5 text-[13px] text-white/85">{subtitle}</p>
      </div>
      <div className="px-2 pb-2">

      {phaseData.state === "no_cmp_detected" ? (
        <div className="rounded-[14px] border border-dashed border-border-strong bg-subtle/60 p-4 text-[13px] text-ink-secondary">
          <div className="font-semibold text-ink-primary">No CMP Banner Detected</div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary">
            Skipped automated consent interaction. If serving EU/UK visitors, ad pixels firing in
            Pre-Consent create GDPR exposure.
          </p>
        </div>
      ) : phaseData.state === "cmp_interaction_failed" ? (
        <div className="rounded-[14px] border border-amber-200 bg-status-warning-bg p-4 text-[12px] text-status-warning">
          CMP banner was detected but blocked automated click interaction inside a closed shadow
          root or cross-origin frame.
        </div>
      ) : phaseData.events.length === 0 ? (
        <div className="rounded-[14px] border border-border-hairline bg-subtle/50 p-4 text-[13px] text-ink-secondary">
          Zero ad or analytics network requests detected in this state.
        </div>
      ) : (
        <div className="space-y-2.5">
          {phaseData.events.map((ev, idx) => (
            <EventRow key={`${ev.vendor}-${ev.tag_id}-${idx}`} ev={ev} phase={phaseData.phase} />
          ))}
        </div>
      )}
      </div>
    </motion.section>
  );
}

export function AuditReportView({ audit, inApp = false }: { audit: PublicAuditPayload; inApp?: boolean }) {
  // Inside the dashboard the user is already a customer: CTAs add the domain to monitoring.
  // Outside, the domain rides through sign-in and onboarding into the Add domain field.
  const monitorHref = `/dashboard?add=${encodeURIComponent(audit.hostname)}${inApp ? "#add-domain" : ""}`;
  const shareUrl = () => (inApp ? `${window.location.origin}/audit/${audit.public_slug}` : window.location.href);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedTicket, setCopiedTicket] = useState(false);
  const [mobileTab, setMobileTab] = useState<ConsentPhase>("pre_consent");

  const verdictVariant: PillVariant =
    audit.status === "waf_blocked"
      ? "WAF BLOCKED"
      : audit.health_score >= 90
        ? "HEALTHY"
        : audit.health_score >= 60
          ? "WARNING"
          : "LEAK";

  // Scores follow EU/UK consent rules. For a store that sells elsewhere, say so instead of alarming.
  const outsideEu = audit.store_region?.region === "non_eu";
  const verdictLabel =
    audit.status === "waf_blocked"
      ? "WAF BLOCKED"
      : audit.health_score >= 90
        ? "HEALTHY"
        : audit.health_score >= 60
          ? "NEEDS ATTENTION"
          : outsideEu
            ? "LEAKS FOR EU VISITORS"
            : "CRITICAL RISK";
  const consentFindings = audit.findings.some((f) => /PRE_CONSENT|REJECT_LEAK|NO_CMP|CONSENT_MODE/.test(f.code));
  const canSave = !inApp && Boolean(audit.expires_at);

  async function handleCopyLink() {
    await navigator.clipboard.writeText(shareUrl());
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  async function handleCopyTicket() {
    if (!audit.ai_fix_preview) return;
    const md = [
      `### [SignalGuard] Tracking & Consent Issue on ${audit.hostname}`,
      `**URL:** ${audit.target_url}`,
      `**Health Score:** ${audit.health_score}/100 | **CMP:** ${audit.cmp_detected ?? "None"}`,
      "",
      `**Executive Impact:** ${audit.ai_fix_preview.executive_impact}`,
      "",
      "**Remediation Steps:**",
      ...audit.ai_fix_preview.remediation_steps.map((s, i) => `${i + 1}. ${s}`),
      "",
      "```js",
      audit.ai_fix_preview.code_or_gtm_snippet,
      "```",
      "",
      `Full 3-State Audit Trace: ${shareUrl()}`,
    ].join("\n");

    await navigator.clipboard.writeText(md);
    setCopiedTicket(true);
    setTimeout(() => setCopiedTicket(false), 2000);
  }

  const phasesMeta: Array<{
    key: ConsentPhase;
    idx: string;
    title: string;
    subtitle: string;
    data: PhaseResult;
    color: string;
  }> = [
    {
      key: "pre_consent",
      idx: "01",
      title: "PRE-CONSENT",
      subtitle: "Zero user interaction",
      data: audit.consent_results.pre_consent,
      color: "bg-mustard",
    },
    {
      key: "reject_all",
      idx: "02",
      title: "REJECT ALL",
      subtitle: "After clicking Deny / Reject",
      data: audit.consent_results.reject_all,
      color: "bg-sky",
    },
    {
      key: "accept_all",
      idx: "03",
      title: "ACCEPT ALL",
      subtitle: "After clicking Allow All",
      data: audit.consent_results.accept_all,
      color: "bg-violet",
    },
  ];

  return (
    <div className={inApp ? "" : "mx-auto mt-6 max-w-[1240px] px-3 pb-12 sm:px-6"}>
     <div className={inApp ? "" : "rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3"}>
     <div className={inApp ? "rounded-[28px] bg-[#f8f8f6] p-3 sm:p-4" : "rounded-[28px] bg-well p-3 sm:p-4"}>
      {/* Zone 1: Executive Verdict Header */}
      <header className="rounded-[var(--radius-tile)] bg-surface p-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex items-center gap-5">
            <HealthScoreGauge score={audit.health_score} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill variant={verdictVariant} label={verdictLabel} />
                <span className="rounded-[14px] border border-border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
                  CMP: {audit.cmp_detected ?? "None Detected"}
                </span>
                <span className="font-mono text-[11px] text-ink-tertiary uppercase">
                  Real browser · {(audit.duration_ms / 1000).toFixed(1)}s
                </span>
              </div>
              <h1 className="mt-2 text-[24px] leading-tight font-semibold tracking-[-0.02em] text-ink-primary">
                {audit.hostname}
              </h1>
              <p className="mt-1 max-w-xl text-[14px] text-ink-secondary">
                {audit.findings[0]?.summary ??
                  "Zero pre-consent leaks or Consent Mode v2 violations detected on this landing page."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-border-hairline bg-surface px-5 text-[13px] font-medium text-ink-primary transition-colors hover:bg-subtle"
            >
              {copiedLink ? <Check className="h-4 w-4 text-status-healthy" /> : <Link2 className="h-4 w-4" />}
              <span>{copiedLink ? "Link Copied" : audit.expires_at && !inApp ? "Copy Shareable Link (7d)" : "Copy shareable link"}</span>
            </button>
            {canSave && (
              <a
                href={`/dashboard/audit/${audit.public_slug}`}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-border-hairline bg-surface px-5 text-[13px] font-medium text-ink-primary transition-colors hover:bg-subtle"
              >
                <BookmarkPlus className="h-4 w-4" />
                <span>Save to workspace</span>
              </a>
            )}
            <a
              href={monitorHref}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-forest px-5 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
            >
              <span>{inApp ? "Monitor this domain" : "Monitor Checkout Funnel"}</span>
            </a>
          </div>
        </div>
      </header>

      {outsideEu && consentFindings && (
        <div className="mt-3 flex items-start gap-3 rounded-[var(--radius-tile)] bg-surface p-5 text-[14px] text-ink-primary">
          <Globe className="mt-0.5 h-5 w-5 shrink-0 text-forest" />
          <div>
            <div className="font-semibold">
              This store looks like it sells outside the EU{audit.store_region?.basis ? ` (${audit.store_region.basis})` : ""}
            </div>
            <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-secondary">
              SignalGuard scores every site against EU and UK consent rules, which require consent before ad and analytics tags
              fire. If you don&apos;t sell to the EU or UK, tags firing before consent may be allowed where you do.
              Duplicate events and missing parameters still cost you data everywhere.
            </p>
          </div>
        </div>
      )}

      {/* WAF Blocked Dedicated State */}
      {audit.status === "waf_blocked" && (
        <div className="mt-6 flex items-start gap-3 rounded-[var(--radius-tile)] bg-status-warning-bg p-5 text-[14px] text-ink-primary">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-warning" />
          <div>
            <div className="font-semibold">Bot Protection Blocked Headless Verification</div>
            <p className="mt-1 text-[13px] text-ink-secondary">
              This storefront presented a WAF challenge (e.g., Cloudflare Turnstile). On paid Site
              and Agency plans, configure a custom whitelisted{" "}
              <code className="font-mono text-[12px]">X-SignalGuard-Monitor</code> header to run
              daily verified journeys cleanly.
            </p>
          </div>
        </div>
      )}

      {/* Mobile Segmented Tabs (375px - 1023px) */}
      <div className="mt-6 grid grid-cols-3 gap-1 rounded-full bg-surface p-1 lg:hidden">
        {phasesMeta.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setMobileTab(p.key)}
            className={`rounded-full py-2 text-[12px] font-semibold transition-colors ${
              mobileTab === p.key
                ? "bg-forest text-white"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            {p.title}
          </button>
        ))}
      </div>

      {/* Zone 2: 3-State Consent Matrix */}
      <div className="mt-4 lg:mt-6">
        <div className="hidden gap-4 lg:grid lg:grid-cols-3">
          {phasesMeta.map((p, idx) => (
            <PhaseColumn
              key={p.key}
              indexLabel={p.idx}
              title={p.title}
              subtitle={p.subtitle}
              phaseData={p.data}
              color={p.color}
              delay={idx * 0.06}
            />
          ))}
        </div>
        <div className="lg:hidden">
          {phasesMeta
            .filter((p) => p.key === mobileTab)
            .map((p) => (
              <PhaseColumn
                key={p.key}
                indexLabel={p.idx}
                title={p.title}
                subtitle={p.subtitle}
                phaseData={p.data}
                color={p.color}
                delay={0}
              />
            ))}
        </div>
      </div>

      {/* Zone 3: AI Remediation Preview & Checkout Funnel Gate */}
      <div className="mt-6 grid gap-4 lg:grid-cols-12">
        {audit.ai_fix_preview && (
          <section className="rounded-[var(--radius-tile)] bg-surface p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-hairline pb-4">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
                  Developer Fix Ticket · Issue 1 of {audit.findings.length}
                </div>
                <h2 className="mt-1 text-[16px] font-semibold text-ink-primary">
                  Copy-Paste Remediation
                </h2>
              </div>
              <button
                type="button"
                onClick={handleCopyTicket}
                className="inline-flex h-10 min-w-[190px] items-center justify-center gap-2 rounded-full bg-forest px-3.5 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
              >
                {copiedTicket ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copied for Jira / Slack</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Developer Ticket</span>
                  </>
                )}
              </button>
            </div>

            <p className="mt-4 text-[14px] font-medium text-ink-primary">
              {audit.ai_fix_preview.executive_impact}
            </p>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13px] leading-relaxed text-ink-secondary">
              {audit.ai_fix_preview.remediation_steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>

            <pre className="mt-4 overflow-x-auto rounded-[14px] border border-border-hairline bg-subtle p-3.5 font-mono text-[12px] text-ink-primary">
              {audit.ai_fix_preview.code_or_gtm_snippet}
            </pre>

            {!inApp && audit.ai_fix_preview.locked_remaining_count > 0 && (
              <div className="mt-4 flex items-center justify-between rounded-[14px] border border-border-hairline bg-canvas px-4 py-3 text-[13px]">
                <span className="flex items-center gap-2 text-ink-secondary">
                  <Lock className="h-4 w-4 text-ink-tertiary" />
                  <span>
                    +{audit.ai_fix_preview.locked_remaining_count} additional finding(s) detected
                  </span>
                </span>
                <a href={monitorHref} className="font-semibold text-ink-primary underline">
                  Unlock All Fixes
                </a>
              </div>
            )}
          </section>
        )}

        <aside
          className={`flex flex-col justify-between rounded-[var(--radius-tile)] bg-surface p-6 ${
            audit.ai_fix_preview ? "lg:col-span-5" : "lg:col-span-12"
          }`}
        >
          <div>
            <div className="text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
              Unmonitored Conversion Depth
            </div>
            <h2 className="mt-1.5 text-[18px] font-semibold tracking-[-0.01em] text-ink-primary">
              Homepage audited. Your Add-to-Cart &amp; Checkout funnel is unmonitored.
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-secondary">
              Theme edits and GTM container publishes silently drop purchase{" "}
              <code className="font-mono text-[12px]">value</code>,{" "}
              <code className="font-mono text-[12px]">currency</code>, and Meta{" "}
              <code className="font-mono text-[12px]">event_id</code> parameters.
            </p>
            <ul className="mt-4 space-y-2 text-[13px] text-ink-primary">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-status-healthy" />
                Daily synthetic Add-to-Cart &amp; Checkout runs (zero code install)
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-status-healthy" />
                60-second clean-session retry before firing Slack alerts
              </li>
{!inApp && (
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-status-healthy" />
                Branded client status pages for agencies ($99/mo for 10 domains)
              </li>
              )}
            </ul>
          </div>

          <div className="mt-6 flex flex-wrap gap-2.5 border-t border-border-hairline pt-4">
            <a
              href={monitorHref}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-forest px-4 text-[13px] font-medium text-white hover:opacity-90"
            >
              {inApp ? "Add domain and build a checkout journey" : "Activate Daily Monitoring — $39/mo"}
            </a>
          </div>
        </aside>
      </div>
     </div>
     </div>
    </div>
  );
}
