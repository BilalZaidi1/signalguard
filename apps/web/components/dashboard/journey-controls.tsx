"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Trash2 } from "lucide-react";
import { deleteJourney, runJourneyNow, updateJourney, type ActionState } from "@/app/dashboard/actions";
import { REGION_LABELS, SCHEDULE_LABELS } from "@/lib/format";
import { inputClass, primaryButton, secondaryButton, whiteButton } from "./ui";

const initial: ActionState = { ok: false, message: "" };

/** "Run now" on the journey hero. On success it links to the new run's page. */
export function RunNowButton({ journeyId, disabledReason }: { journeyId: string; disabledReason?: string }) {
  const [state, action, pending] = useActionState(runJourneyNow, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="journey_id" value={journeyId} />
      <button className={whiteButton} disabled={pending || Boolean(disabledReason)} title={disabledReason}>
        <Play className="h-4 w-4" /> {pending ? "Starting…" : "Run now"}
      </button>
      {state.message && (
        <span role="status" className="text-[13px] text-white/90">
          {state.message}
          {state.ok && state.secret && (
            <>
              {" "}
              <a href={`/dashboard/runs/${state.secret}`} className="font-semibold underline">Watch the run</a>
            </>
          )}
        </span>
      )}
      {!state.message && disabledReason && <span className="text-[13px] text-white/80">{disabledReason}</span>}
    </form>
  );
}

export function JourneySettingsForm(props: {
  journeyId: string;
  name: string;
  startUrl: string;
  schedule: string;
  region: string;
}) {
  const [state, action, pending] = useActionState(updateJourney, initial);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="journey_id" value={props.journeyId} />
      <label className="block text-[13px] font-medium">
        Name
        <input name="name" defaultValue={props.name} required minLength={2} maxLength={80} className={`${inputClass} mt-1`} />
      </label>
      <label className="block text-[13px] font-medium">
        Start URL
        <input name="start_url" type="url" defaultValue={props.startUrl} required className={`${inputClass} mt-1`} />
        <span className="mt-1 block text-[12px] font-normal text-ink-tertiary">Point it at an in-stock product if runs stop on “out of stock”.</span>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-[13px] font-medium">
          Schedule
          <select name="schedule_preset" defaultValue={props.schedule} className={`${inputClass} mt-1`}>
            {Object.entries(SCHEDULE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </label>
        <label className="block text-[13px] font-medium">
          Browser region
          <select name="proxy_region" defaultValue={props.region} className={`${inputClass} mt-1`}>
            {Object.entries(REGION_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button className={primaryButton} disabled={pending}>{pending ? "Saving…" : "Save changes"}</button>
        {state.message && (
          <p role="status" className={`text-[13px] ${state.ok ? "text-status-healthy" : "text-status-critical"}`}>{state.message}</p>
        )}
      </div>
    </form>
  );
}

/** Two-step delete so one stray click can't remove a journey and its incidents. */
export function DeleteJourneyButton({ journeyId, name }: { journeyId: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-status-critical hover:underline">
        <Trash2 className="h-4 w-4" /> Delete journey
      </button>
    );
  }
  return (
    <form action={deleteJourney} className="space-y-2 rounded-[16px] bg-status-critical-bg p-4">
      <input type="hidden" name="journey_id" value={journeyId} />
      <p className="text-[13px] text-ink-primary">
        Delete <strong>{name}</strong>? Its open incidents are removed too. Past runs stay in the domain's history.
      </p>
      <div className="flex gap-2">
        <button className="inline-flex items-center gap-1.5 rounded-full bg-status-critical px-4 py-2 text-[13px] font-medium text-white">Delete permanently</button>
        <button type="button" onClick={() => setConfirming(false)} className={secondaryButton}>Cancel</button>
      </div>
    </form>
  );
}

/** Re-renders the page every few seconds while a run is still in flight. */
export function AutoRefresh({ active, intervalMs = 8000 }: { active: boolean; intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(t);
  }, [active, intervalMs, router]);
  if (!active) return null;
  return (
    <p className="flex items-center gap-2 text-[13px] text-white/85">
      <span className="h-2 w-2 animate-pulse rounded-full bg-mustard" aria-hidden="true" /> This page updates on its own.
    </p>
  );
}
