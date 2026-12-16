"use client";

import { startTransition, useActionState, useState } from "react";
import {
  addDomain,
  clearBotAllowlist,
  generateBotAllowlist,
  createWorkspace,
  removeBrandLogo,
  uploadBrandLogo,
  generateDeployToken,
  saveSlackWebhook,
  sendTestAlert,
  setEmailAlerts,
  updateStatusPage,
  updateWorkspaceSettings,
  type ActionState,
} from "@/app/dashboard/actions";
import { inputClass, primaryButton, secondaryButton } from "./ui";

const initial: ActionState = { ok: false, message: "" };

function Feedback({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return (
    <p role="status" className={`text-[13px] ${state.ok ? "text-status-healthy" : "text-status-critical"}`}>
      {state.message}
    </p>
  );
}

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={secondaryButton}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

export function OnboardingForm() {
  const [state, action, pending] = useActionState(createWorkspace, initial);
  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="timezone" value={tz} />
      <div>
        <label htmlFor="name" className="mb-1.5 block text-[13px] font-medium text-ink-primary">
          Agency or brand name
        </label>
        <input id="name" name="name" required minLength={2} maxLength={60} placeholder="Northwind Growth" className={inputClass} />
      </div>
      <button disabled={pending} className={`${primaryButton} w-full`}>
        {pending ? "Creating…" : "Create workspace"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function AddDomainForm({ disabled, defaultHostname }: { disabled?: boolean; defaultHostname?: string }) {
  const [state, action, pending] = useActionState(addDomain, initial);
  return (
    <form action={action} className="flex flex-wrap items-start gap-2">
      <input
        name="hostname"
        required
        defaultValue={defaultHostname}
        disabled={disabled}
        placeholder="shop.client.com"
        aria-label="Domain to monitor"
        className={`${inputClass} min-w-[200px] flex-1`}
      />
      <button disabled={pending || disabled} className={primaryButton}>
        {pending ? "Adding…" : "Add domain"}
      </button>
      <div className="w-full">
        <Feedback state={state} />
      </div>
    </form>
  );
}

const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

export function WorkspaceSettingsForm(props: { name: string; timezone: string; dayHour: string; canEdit: boolean }) {
  const [state, dispatch, pending] = useActionState(updateWorkspaceSettings, initial);
  const [day, hour] = props.dayHour.split("_");
  const [selDay, setSelDay] = useState(day ?? "MON");
  const [selHour, setSelHour] = useState(hour ?? "08");
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [props.timezone];
  return (
    // Submitted by hand: a <form action> resets its fields after saving, which would show the old digest time.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => dispatch(fd));
      }}
      className="space-y-4"
    >
      <fieldset disabled={!props.canEdit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-[13px] font-medium" htmlFor="ws-name">Workspace name</label>
          <input id="ws-name" name="name" defaultValue={props.name} className={inputClass} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-[13px] font-medium" htmlFor="tz">Digest time zone</label>
            <select id="tz" name="digest_timezone" defaultValue={props.timezone} className={inputClass}>
              {(zones.includes(props.timezone) ? zones : [props.timezone, ...zones]).map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-medium">Digest day &amp; hour</label>
            <div className="flex gap-2">
              <select aria-label="Digest day" value={selDay} onChange={(e) => setSelDay(e.target.value)} className={inputClass}>
                {DAYS.map((d) => <option key={d}>{d}</option>)}
              </select>
              <select aria-label="Digest hour" value={selHour} onChange={(e) => setSelHour(e.target.value)} className={inputClass}>
                {Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0")).map((h) => (
                  <option key={h} value={h}>{h}:00</option>
                ))}
              </select>
            </div>
            <input type="hidden" name="digest_day_hour" value={`${selDay}_${selHour}`} />
          </div>
        </div>
        <button disabled={pending} className={primaryButton}>{pending ? "Saving…" : "Save settings"}</button>
      </fieldset>
      {!props.canEdit && <p className="text-[13px] text-ink-tertiary">Only the workspace owner can edit these settings.</p>}
      <Feedback state={state} />
    </form>
  );
}

export function SlackForm({ connected, canEdit }: { connected: boolean; canEdit: boolean }) {
  const [state, action, pending] = useActionState(saveSlackWebhook, initial);
  return (
    <form action={action} className="space-y-3">
      <p className="text-[13px] text-ink-secondary">
        {connected ? "Slack is connected. Paste a new URL to replace it, or save empty to disconnect." : "Paste a Slack incoming webhook URL to get incident alerts and the weekly digest in a channel."}
      </p>
      <fieldset disabled={!canEdit} className="flex flex-wrap gap-2">
        <input
          name="slack_webhook_url"
          type="url"
          placeholder="https://hooks.slack.com/services/…"
          aria-label="Slack webhook URL"
          className={`${inputClass} max-w-lg`}
        />
        <button disabled={pending} className={primaryButton}>{pending ? "Saving…" : "Save"}</button>
      </fieldset>
      <Feedback state={state} />
    </form>
  );
}

export function DeployTokenForm({ domainId, hasToken, appUrl }: { domainId: string; hasToken: boolean; appUrl: string }) {
  const [state, action, pending] = useActionState(generateDeployToken, initial);
  const endpoint = `${appUrl}/api/v1/webhooks/trigger/${domainId}`;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="domain_id" value={domainId} />
      <p className="text-[13px] text-ink-secondary">
        Call this from your CI after each deploy to re-verify tracking immediately.
        {hasToken && !state.secret && " A token exists. Generating a new one revokes it."}
      </p>
      <pre className="overflow-x-auto rounded-[14px] bg-subtle p-3 font-mono text-[12px] text-ink-primary">
{`curl -X POST ${endpoint} \\
  -H "Authorization: Bearer ${state.secret ?? "sg_wh_…"}"`}
      </pre>
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={pending} className={secondaryButton}>
          {pending ? "Generating…" : hasToken ? "Rotate token" : "Generate token"}
        </button>
        {state.secret && <CopyButton value={state.secret} label="Copy token" />}
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function StatusPageForm(props: {
  domainId: string;
  enabled: boolean;
  slug: string | null;
  hasPasscode: boolean;
  defaultSlug: string;
}) {
  const [state, action, pending] = useActionState(updateStatusPage, initial);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="domain_id" value={props.domainId} />
      <label className="flex items-center gap-2 text-[13px] font-medium">
        <input type="checkbox" name="enabled" defaultChecked={props.enabled} /> Public client status page
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-[13px] font-medium" htmlFor={`slug-${props.domainId}`}>Page slug</label>
          <input id={`slug-${props.domainId}`} name="slug" defaultValue={props.slug ?? props.defaultSlug} className={inputClass} />
        </div>
        <div>
          <label className="mb-1.5 block text-[13px] font-medium" htmlFor={`pass-${props.domainId}`}>
            6-digit passcode {props.hasPasscode && <span className="text-ink-tertiary">(set)</span>}
          </label>
          <input id={`pass-${props.domainId}`} name="passcode" inputMode="numeric" pattern="\d{6}" placeholder="Optional" className={inputClass} />
        </div>
      </div>
      {props.hasPasscode && (
        <label className="flex items-center gap-2 text-[13px] text-ink-secondary">
          <input type="checkbox" name="clear_passcode" /> Remove passcode
        </label>
      )}
      <button disabled={pending} className={primaryButton}>{pending ? "Saving…" : "Save status page"}</button>
      <Feedback state={state} />
    </form>
  );
}

export function TestAlertButton({ channel, disabled }: { channel: "slack" | "email"; disabled?: boolean }) {
  const [state, action, pending] = useActionState(sendTestAlert, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="channel" value={channel} />
      <button disabled={pending || disabled} className={secondaryButton}>
        {pending ? "Sending…" : channel === "slack" ? "Send test to Slack" : "Send test email to me"}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function EmailAlertsForm({ enabled, canEdit }: { enabled: boolean; canEdit: boolean }) {
  const [state, dispatch, pending] = useActionState(setEmailAlerts, initial);
  const [on, setOn] = useState(enabled);
  // Submitted by hand: a <form action> resets its fields after saving, which would flip this switch back.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData();
    if (on) fd.set("email_alerts_enabled", "on");
    startTransition(() => dispatch(fd));
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <fieldset disabled={!canEdit || pending} className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-3 text-[14px] font-medium">
          <input
            type="checkbox"
            name="email_alerts_enabled"
            checked={on}
            onChange={(e) => setOn(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 rounded-full bg-border-strong transition-colors peer-checked:bg-forest peer-focus-visible:ring-4 peer-focus-visible:ring-forest/20 after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
          />
          Email incident alerts to every member
        </label>
        <button className={secondaryButton}>{pending ? "Saving…" : "Save"}</button>
      </fieldset>
      <Feedback state={state} />
    </form>
  );
}

export function BotProtectionForm(props: { domainId: string; userAgent: string | null; headerKey: string | null; canGenerate: boolean }) {
  const [state, action, pending] = useActionState(generateBotAllowlist, initial);
  const configured = Boolean(props.headerKey) || Boolean(state.secret);
  const headerName = props.headerKey ?? "X-SignalGuard-Key";
  const uaToken = props.userAgent?.match(/SignalGuardMonitor\/1\.0 \(id:[a-z0-9]+\)/)?.[0] ?? null;
  const headerValue = state.secret ?? null;
  const cfExpression = `(any(http.request.headers["${headerName.toLowerCase()}"][*] eq "${headerValue ?? "YOUR_HEADER_VALUE"}"))`;

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-ink-secondary">
        {configured
          ? "Allowlisting is on: every run, calibration and scan of this domain sends the header below."
          : "If runs come back “Blocked by bot protection”, let SignalGuard's browser through your firewall with a secret header."}
      </p>

      {configured && (
        <dl className="space-y-3 rounded-[16px] bg-well p-4 text-[13px]">
          <div>
            <dt className="font-medium">Header</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2">
              <code className="rounded-md bg-surface px-2 py-1 font-mono text-[12px]">{headerName}: {headerValue ?? "•••••••• (shown once; regenerate to get a new one)"}</code>
              {headerValue && <CopyButton value={headerValue} label="Copy value" />}
            </dd>
          </div>
          {uaToken && (
            <div>
              <dt className="font-medium">User-Agent ends with</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2">
                <code className="rounded-md bg-surface px-2 py-1 font-mono text-[12px]">{uaToken}</code>
                <CopyButton value={uaToken} />
              </dd>
            </div>
          )}
        </dl>
      )}

      <form action={action} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="domain_id" value={props.domainId} />
        <button disabled={pending || !props.canGenerate} className={configured ? secondaryButton : primaryButton}>
          {pending ? "Generating…" : configured ? "Regenerate values" : "Generate allowlisting values"}
        </button>
        {!props.canGenerate && <span className="text-[12px] text-ink-tertiary">Available on paid plans.</span>}
      </form>
      <Feedback state={state} />

      {configured && (
        <details className="rounded-[16px] border border-border-hairline p-4 text-[13px] text-ink-secondary">
          <summary className="cursor-pointer font-semibold text-ink-primary">How to allow it in your firewall</summary>
          <div className="mt-3 space-y-3 leading-relaxed">
            <div>
              <p className="font-medium text-ink-primary">Cloudflare</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5">
                <li>Open the site in Cloudflare, then Security → WAF → Custom rules → Create rule.</li>
                <li>Choose “Edit expression” and paste:</li>
              </ol>
              <div className="mt-2 flex flex-wrap items-start gap-2">
                <code className="block max-w-full overflow-x-auto rounded-md bg-well px-2 py-1.5 font-mono text-[12px]">{cfExpression}</code>
                {headerValue && <CopyButton value={cfExpression} label="Copy rule" />}
              </div>
              <ol start={3} className="mt-2 list-decimal space-y-1 pl-5">
                <li>Set the action to <strong>Skip</strong>, tick every option it offers (remaining custom rules, rate limiting, managed rules, Super Bot Fight Mode), then deploy.</li>
              </ol>
              <p className="mt-1 text-[12px] text-ink-tertiary">Cloudflare's free “Bot Fight Mode” can't be skipped by rules. If it's on and runs stay blocked, turn it off for this site.</p>
            </div>
            <div>
              <p className="font-medium text-ink-primary">Akamai, Imperva, Sucuri, AWS WAF and others</p>
              <p className="mt-1">Add an allow rule for requests whose <code className="font-mono">{headerName}</code> header equals the value above. If your firewall can only match the User-Agent, allow the token shown above; that's weaker, because anyone can copy a User-Agent.</p>
            </div>
            <div>
              <p className="font-medium text-ink-primary">Shopify-hosted stores</p>
              <p className="mt-1">Shopify's own bot protection has no merchant setting. Most storefronts don't challenge SignalGuard; if yours does, contact us.</p>
            </div>
          </div>
        </details>
      )}

      {configured && (
        <form action={clearBotAllowlist}>
          <input type="hidden" name="domain_id" value={props.domainId} />
          <button className="text-[13px] font-medium text-status-critical hover:underline">Remove allowlisting</button>
        </form>
      )}
    </div>
  );
}

export function BrandLogoForm({ logoUrl, workspaceName, canEdit }: { logoUrl: string | null; workspaceName: string; canEdit: boolean }) {
  const [state, action, pending] = useActionState(uploadBrandLogo, initial);
  const [preview, setPreview] = useState<string | null>(null);
  const shown = preview ?? logoUrl;
  return (
    <div className="space-y-4">
      <div className="flex min-h-[88px] items-center justify-center rounded-[18px] border border-dashed border-border-hairline bg-subtle px-6 py-5">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt={`${workspaceName} logo`} className="max-h-12 max-w-[220px] object-contain" />
        ) : (
          <span className="text-[13px] text-ink-tertiary">No logo yet. Status pages show your workspace name instead.</span>
        )}
      </div>
      {canEdit && (
        <form action={action} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              name="logo"
              type="file"
              required
              accept="image/png,image/jpeg,image/webp"
              aria-label="Logo file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setPreview(f ? URL.createObjectURL(f) : null);
              }}
              className="min-w-0 flex-1 text-[13px] file:mr-3 file:rounded-full file:border-0 file:bg-surface file:px-4 file:py-2 file:text-[13px] file:font-medium file:text-ink-primary"
            />
            <button disabled={pending} className={primaryButton}>{pending ? "Uploading…" : "Upload logo"}</button>
          </div>
          <p className="text-[12px] text-ink-tertiary">PNG, JPEG or WebP, up to 512 KB. Wide logos on a transparent background look best, for example 600 × 200.</p>
          <Feedback state={state} />
        </form>
      )}
      {canEdit && logoUrl && (
        <form action={removeBrandLogo}>
          <button className="text-[13px] font-medium text-status-critical hover:underline">Remove logo</button>
        </form>
      )}
    </div>
  );
}
