"use client";

import { startTransition, useActionState, useState } from "react";
import { PERMISSION_GROUPS, PERMISSION_INFO, type Permission } from "@signalguard/core";
import type { ActionState } from "@/app/dashboard/actions";
import { changeMemberRole, deleteRole, inviteMember, joinWorkspace, renewInvite, saveRole } from "@/app/dashboard/team-actions";
import { CopyButton } from "./forms";
import { inputClass, primaryButton, secondaryButton } from "./ui";

const initial: ActionState = { ok: false, message: "" };

export interface RoleOption {
  id: string;
  name: string;
  description: string;
}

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

const selectClass = "rounded-full border border-border-hairline bg-surface px-4 py-2.5 text-[14px]";

/** Invite by email with any role the inviter is allowed to give. */
export function InviteForm({ roles, defaultRoleId, disabled }: { roles: RoleOption[]; defaultRoleId: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState(inviteMember, initial);
  const [roleId, setRoleId] = useState(defaultRoleId);
  const role = roles.find((r) => r.id === roleId) ?? roles[0];
  return (
    <form action={action} className="space-y-3">
      <fieldset disabled={disabled || pending} className="flex flex-wrap gap-2">
        <input name="email" type="email" required placeholder="teammate@agency.com" aria-label="Email address" className={`${inputClass} min-w-[220px] flex-1`} />
        <select name="role_id" aria-label="Role" value={role?.id} onChange={(e) => setRoleId(e.target.value)} className={selectClass}>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <button className={primaryButton}>{pending ? "Inviting…" : "Send invite"}</button>
      </fieldset>
      {role && (
        <p className="text-[12px] text-ink-tertiary">
          <span className="font-semibold text-ink-secondary">{role.name}:</span> {role.description || "A custom role."}
        </p>
      )}
      <Feedback state={state} />
      {state.ok && <LinkReveal link={state.secret} />}
    </form>
  );
}

export function RoleSelect({ userId, roleId, email, roles }: { userId: string; roleId: string; email: string; roles: RoleOption[] }) {
  const [state, dispatch, pending] = useActionState(changeMemberRole, initial);
  return (
    <div className="flex flex-col items-end gap-1">
      <select
        aria-label={`Role for ${email}`}
        defaultValue={roleId}
        disabled={pending}
        onChange={(e) => {
          const fd = new FormData();
          fd.set("user_id", userId);
          fd.set("role_id", e.target.value);
          startTransition(() => dispatch(fd));
        }}
        className="rounded-full border border-border-hairline bg-surface px-3 py-1.5 text-[13px]"
      >
        {roles.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      {state.message && <Feedback state={state} />}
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

/* ---------- Custom roles ---------- */

/**
 * Create or edit a custom role. Permissions the editor doesn't hold are shown but can't be ticked:
 * nobody can hand out more access than they have.
 */
export function RoleEditor(props: {
  roleId?: string;
  name?: string;
  description?: string;
  permissions: Permission[];
  grantable: Permission[];
  membersWithRole?: number;
}) {
  const [state, action, pending] = useActionState(saveRole, initial);
  const [selected, setSelected] = useState<Set<Permission>>(new Set(props.permissions));
  const grantable = new Set(props.grantable);
  const toggle = (p: Permission) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });

  return (
    <form action={action} className="space-y-5">
      {props.roleId && <input type="hidden" name="role_id" value={props.roleId} />}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold text-ink-primary">Role name</span>
          <input name="name" required minLength={2} maxLength={40} defaultValue={props.name} placeholder="Client lead" className={inputClass} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold text-ink-primary">
            Description <span className="font-normal text-ink-tertiary">(optional)</span>
          </span>
          <input name="description" maxLength={200} defaultValue={props.description} placeholder="What this role is for" className={inputClass} />
        </label>
      </div>

      <div className="space-y-4">
        {PERMISSION_GROUPS.map((group) => (
          <fieldset key={group.title} className="rounded-[18px] bg-subtle p-4">
            <legend className="sr-only">{group.title}</legend>
            <p aria-hidden="true" className="mb-2 text-[12px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
              {group.title}
            </p>
            <div className="grid gap-2 md:grid-cols-2">
              {group.permissions.map((p) => {
                const allowed = grantable.has(p);
                const checked = selected.has(p);
                return (
                  <label
                    key={p}
                    className={`flex items-start gap-3 rounded-[14px] bg-surface p-3 ${allowed ? "cursor-pointer hover:ring-1 hover:ring-border-strong" : "opacity-60"}`}
                  >
                    <input
                      type="checkbox"
                      name="permissions"
                      value={p}
                      checked={checked}
                      disabled={!allowed}
                      onChange={() => toggle(p)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-forest)]"
                    />
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold text-ink-primary">{PERMISSION_INFO[p].label}</span>
                      <span className="block text-[12px] text-ink-secondary">{PERMISSION_INFO[p].description}</span>
                      {!allowed && <span className="mt-0.5 block text-[12px] text-ink-tertiary">Your role doesn't have this, so you can't give it.</span>}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      <p className="text-[13px] text-ink-secondary">
        {selected.size === 0 ? "No permissions ticked: people with this role can see everything but change nothing." : `${selected.size} permission${selected.size === 1 ? "" : "s"} ticked.`}
        {props.membersWithRole ? ` ${props.membersWithRole} ${props.membersWithRole === 1 ? "person has" : "people have"} this role, and changes apply to them straight away.` : ""}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : props.roleId ? "Save role" : "Create role"}
        </button>
        <a href="/dashboard/team/roles" className={secondaryButton}>
          Cancel
        </a>
      </div>
      <Feedback state={state} />
    </form>
  );
}

/** Delete a custom role; anyone who has it moves to the replacement role first. */
export function DeleteRoleForm({ roleId, roleName, inUse, replacements }: { roleId: string; roleName: string; inUse: number; replacements: RoleOption[] }) {
  const [state, action, pending] = useActionState(deleteRole, initial);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="text-[13px] font-medium text-status-critical hover:underline">
        Delete
      </button>
    );
  }
  return (
    <form action={action} className="w-full space-y-2 rounded-[16px] bg-status-critical-bg p-3">
      <input type="hidden" name="role_id" value={roleId} />
      <p className="text-[13px] text-ink-primary">
        Delete the {roleName} role?
        {inUse > 0 ? ` ${inUse} ${inUse === 1 ? "person or invite uses" : "people and invites use"} it and will move to:` : " Nobody has it."}
      </p>
      {inUse > 0 && (
        <select name="replacement_role_id" aria-label="Move people to" defaultValue={replacements[replacements.length - 1]?.id} className={selectClass}>
          {replacements.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      )}
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} className="inline-flex items-center rounded-full bg-status-critical px-4 py-2 text-[13px] font-medium text-white">
          {pending ? "Deleting…" : "Delete role"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={secondaryButton}>
          Cancel
        </button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

