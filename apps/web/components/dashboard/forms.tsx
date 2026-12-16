"use client";

import { useActionState, useState } from "react";
import {
  addDomain,
  createWorkspace,
  generateDeployToken,
  saveSlackWebhook,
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

export function AddDomainForm({ disabled }: { disabled?: boolean }) {
  const [state, action, pending] = useActionState(addDomain, initial);
  return (
    <form action={action} className="flex flex-wrap items-start gap-2">
      <input
        name="hostname"
        required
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
  const [state, action, pending] = useActionState(updateWorkspaceSettings, initial);
  const [day, hour] = props.dayHour.split("_");
  const [selDay, setSelDay] = useState(day ?? "MON");
  const [selHour, setSelHour] = useState(hour ?? "08");
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [props.timezone];
  return (
    <form action={action} className="space-y-4">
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
