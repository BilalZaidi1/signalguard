"use client";

import { startTransition, useActionState, useState } from "react";
import { ROLE_DESCRIPTIONS } from "@signalguard/core";
import type { ActionState } from "@/app/dashboard/actions";
import { changeMemberRole, inviteMember, joinWorkspace, renewInvite } from "@/app/dashboard/team-actions";
import { CopyButton } from "./forms";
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

function LinkReveal({ link }: { link?: string }) {
  if (!link) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-[16px] bg-subtle p-2 pl-4">
      <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink-secondary">{link}</code>
      <CopyButton value={link} label="Copy invite link" />
    </div>
  );
}

export function InviteForm({ disabled }: { disabled?: boolean }) {
  const [state, action, pending] = useActionState(inviteMember, initial);
  const [role, setRole] = useState<"member" | "admin">("member");
  return (
    <form action={action} className="space-y-3">
      <fieldset disabled={disabled || pending} className="flex flex-wrap gap-2">
        <input name="email" type="email" required placeholder="teammate@agency.com" aria-label="Email address" className={`${inputClass} min-w-[220px] flex-1`} />
        <select
          name="role"
          aria-label="Role"
          value={role}
          onChange={(e) => setRole(e.target.value === "admin" ? "admin" : "member")}
          className="rounded-full border border-border-hairline bg-surface px-4 py-2.5 text-[14px]"
        >
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <button className={primaryButton}>{pending ? "Inviting…" : "Send invite"}</button>
      </fieldset>
      <p className="text-[12px] text-ink-tertiary">{role === "admin" ? "Admin" : "Member"}: {ROLE_DESCRIPTIONS[role]}</p>
      <Feedback state={state} />
      {state.ok && <LinkReveal link={state.secret} />}
    </form>
  );
}

export function RoleSelect({ userId, role, email }: { userId: string; role: "admin" | "member"; email: string }) {
  const [state, dispatch, pending] = useActionState(changeMemberRole, initial);
  return (
    <div className="flex flex-col items-end gap-1">
      <select
        aria-label={`Role for ${email}`}
        defaultValue={role}
        disabled={pending}
        onChange={(e) => {
          const fd = new FormData();
          fd.set("user_id", userId);
          fd.set("role", e.target.value);
          startTransition(() => dispatch(fd));
        }}
        className="rounded-full border border-border-hairline bg-surface px-3 py-1.5 text-[13px]"
      >
        <option value="member">Member</option>
        <option value="admin">Admin</option>
      </select>
      {state.message && !state.ok && <Feedback state={state} />}
    </div>
  );
}

/** A button that asks once more before submitting a destructive server action. */
export function ConfirmAction(props: {
  action: (formData: FormData) => Promise<void>;
  fields: Record<string, string>;
  label: string;
  confirmLabel: string;
  prompt: string;
  tone?: "danger" | "neutral";
}) {
  const [confirming, setConfirming] = useState(false);
  const danger = props.tone !== "neutral";
  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className={`text-[13px] font-medium hover:underline ${danger ? "text-status-critical" : "text-forest"}`}
      >
        {props.label}
      </button>
    );
  }
  return (
    <form action={props.action} className={`w-full space-y-2 rounded-[16px] p-3 ${danger ? "bg-status-critical-bg" : "bg-sage-soft"}`}>
      {Object.entries(props.fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <p className="text-[13px] text-ink-primary">{props.prompt}</p>
      <div className="flex flex-wrap gap-2">
        <button className={`inline-flex items-center rounded-full px-4 py-2 text-[13px] font-medium text-white ${danger ? "bg-status-critical" : "bg-forest"}`}>
          {props.confirmLabel}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={secondaryButton}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function RenewInviteButton({ inviteId }: { inviteId: string }) {
  const [state, action, pending] = useActionState(renewInvite, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="invite_id" value={inviteId} />
      <button disabled={pending} className="text-[13px] font-medium text-forest hover:underline">
        {pending ? "Creating…" : "New link"}
      </button>
      <Feedback state={state} />
      {state.ok && <LinkReveal link={state.secret} />}
    </form>
  );
}

/** Join from an invite link (token) or from the list of invites shown after sign-in (invite id). */
export function JoinWorkspaceButton({ token, inviteId, label = "Join workspace", className }: { token?: string; inviteId?: string; label?: string; className?: string }) {
  const [state, action, pending] = useActionState(joinWorkspace, initial);
  return (
    <form action={action} className="space-y-2">
      {token && <input type="hidden" name="token" value={token} />}
      {inviteId && <input type="hidden" name="invite_id" value={inviteId} />}
      <button disabled={pending} className={className ?? primaryButton}>
        {pending ? "Joining…" : label}
      </button>
      <Feedback state={state} />
    </form>
  );
}
