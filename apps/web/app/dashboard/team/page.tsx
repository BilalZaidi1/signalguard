import { Check } from "lucide-react";
import { PERMISSION_INFO, PLAN_LIMITS, SYSTEM_ROLES } from "@signalguard/core";
import { leaveWorkspace, removeMember, revokeInvite, transferOwnership } from "@/app/dashboard/team-actions";
import { TeamTabs } from "@/components/dashboard/TeamTabs";
import { ConfirmAction, InviteForm, RenewInviteButton, RoleSelect } from "@/components/dashboard/team";
import { Card, PageHeader, SegmentedBar, Sheet, primaryButton } from "@/components/dashboard/ui";
import { isEmailConfigured } from "@/lib/email";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { loadTeam } from "@/lib/team";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Team — SignalGuard" };

interface InviteRow {
  id: string;
  email: string;
  role_id: string;
  expires_at: string;
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function initials(email: string | null): string {
  const local = (email ?? "?").split("@")[0] ?? "?";
  const parts = local.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function expiresLabel(iso: string, now: number): string {
  const days = Math.ceil((new Date(iso).getTime() - now) / 864e5);
  if (days <= 0) return "Expired";
  return days === 1 ? "Expires tomorrow" : `Expires in ${days} days`;
}

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ leave?: string; transferred?: string }> }) {
  const { leave, transferred } = await searchParams;
  const ctx = await getWorkspaceContext();
  const { workspace, user, isOwner } = ctx;
  const plan = PLAN_LIMITS[workspace.plan_tier];
  const canInvite = ctx.can("team.invite");
  const [{ roles, members }, { data: inviteData }] = await Promise.all([
    loadTeam(ctx),
    canInvite
      ? getSupabaseServiceClient()
          .from("workspace_invites")
          .select("id, email, role_id, expires_at")
          .eq("workspace_id", workspace.id)
          .is("accepted_at", null)
          .is("revoked_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as InviteRow[] }),
  ]);
  const invites = (inviteData ?? []) as InviteRow[];
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const assignable = roles.filter((r) => r.assignable).map((r) => ({ id: r.id, name: r.name, description: r.description }));
  const defaultRoleId = assignable.find((r) => r.id === SYSTEM_ROLES.member.id)?.id ?? assignable[assignable.length - 1]?.id ?? "";
  const now = Date.now();
  const openInvites = invites.filter((i) => new Date(i.expires_at).getTime() > now).length;
  const used = members.length + openInvites;
  const teamPlan = plan.seats > 1;
  const full = used >= plan.seats;

  return (
    <div className="max-w-5xl">
      <PageHeader title="Team" subtitle="Invite teammates and choose what each person can do." />
      <TeamTabs active="members" />
      <Sheet className="space-y-3">
        {leave === "owner" && (
          <p className="rounded-[14px] bg-status-warning-bg px-4 py-3 text-[13px] text-status-warning">
            The owner can't leave the workspace. Make someone else the owner first.
          </p>
        )}
        {transferred && (
          <p className="rounded-[14px] bg-status-healthy-bg px-4 py-3 text-[13px] text-status-healthy">Ownership transferred. You now have the Admin role.</p>
        )}
        {members.length > plan.seats && (
          <p className="rounded-[14px] bg-status-warning-bg px-4 py-3 text-[13px] text-status-warning">
            The {plan.label} plan includes {plan.seats} {plan.seats === 1 ? "seat" : "seats"}, and {members.length} people are in this workspace.
            Everyone keeps access, but you can't invite anyone new until you remove people or upgrade.
          </p>
        )}

        {teamPlan ? (
          <Card title="Invite someone">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13px] text-ink-secondary">
                <span className="font-semibold text-ink-primary">
                  {used} of {plan.seats} seats
                </span>{" "}
                used{openInvites > 0 ? ` (${members.length} ${members.length === 1 ? "member" : "members"}, ${openInvites} open ${openInvites === 1 ? "invite" : "invites"})` : ""}
              </p>
              <div className="w-40">
                <SegmentedBar segments={plan.seats} filled={Math.min(used, plan.seats)} />
              </div>
            </div>
            {canInvite ? (
              <>
                <InviteForm roles={assignable} defaultRoleId={defaultRoleId} disabled={full} />
                {full && <p className="mt-2 text-[13px] text-ink-secondary">Every seat is taken. Remove someone or revoke an invite to invite someone else.</p>}
                {!isEmailConfigured() && (
                  <p className="mt-3 text-[12px] text-ink-tertiary">Email isn't set up on this deployment yet, so copy each invite link and send it yourself.</p>
                )}
              </>
            ) : (
              <p className="text-[13px] text-ink-secondary">Your role can't invite people. Ask the workspace owner or an admin.</p>
            )}
          </Card>
        ) : (
          <Card title="Bring your team">
            <p className="max-w-xl text-[14px] text-ink-secondary">
              Teams are on the Agency plan ({PLAN_LIMITS.agency.seats} seats) and the Scale plan ({PLAN_LIMITS.scale.seats} seats). Everyone gets their own
              sign-in and alerts, and roles decide what each person can change.
            </p>
            {ctx.can("billing.manage") ? (
              <a href="/dashboard/billing" className={`${primaryButton} mt-4`}>
                Compare plans
              </a>
            ) : (
              <p className="mt-3 text-[13px] text-ink-tertiary">Ask someone who manages billing to upgrade.</p>
            )}
          </Card>
        )}

        <Card title={`Members · ${members.length}`}>
          <ul className="divide-y divide-border-hairline">
            {members.map((m) => {
              const isYou = m.userId === user.id;
              const email = m.email ?? "Unknown user";
              return (
                <li key={m.userId} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage-soft text-[13px] font-semibold text-forest" aria-hidden="true">
                    {initials(m.email)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-ink-primary">
                      {email}
                      {isYou && <span className="ml-1.5 font-normal text-ink-tertiary">(you)</span>}
                    </p>
                    <p className="text-[12px] text-ink-tertiary">Joined {dateFmt.format(new Date(m.joinedAt))}</p>
                  </div>
                  {m.manageable && m.roleId ? (
                    <RoleSelect userId={m.userId} roleId={m.roleId} email={email} roles={assignable} />
                  ) : (
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${m.isOwner ? "bg-forest text-white" : "bg-subtle text-ink-secondary"}`}
                    >
                      {m.roleName}
                    </span>
                  )}
                  <div className="flex w-full flex-wrap justify-end gap-3 sm:w-auto">
                    {isOwner && !m.isOwner && (
                      <ConfirmAction
                        action={transferOwnership}
                        fields={{ user_id: m.userId }}
                        label="Make owner"
                        confirmLabel="Transfer ownership"
                        prompt={`Make ${email} the owner? They'll get every permission, billing included, and you'll have the Admin role.`}
                        tone="neutral"
                      />
                    )}
                    {m.manageable && (
                      <ConfirmAction
                        action={removeMember}
                        fields={{ user_id: m.userId }}
                        label="Remove"
                        confirmLabel="Remove from workspace"
                        prompt={`Remove ${email}? They lose access straight away. You can invite them again later.`}
                      />
                    )}
                    {isYou && !isOwner && (
                      <ConfirmAction
                        action={leaveWorkspace}
                        fields={{}}
                        label="Leave workspace"
                        confirmLabel="Leave"
                        prompt={`Leave ${workspace.name}? You'll lose access until someone invites you again.`}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        {canInvite && invites.length > 0 && (
          <Card title={`Invites · ${invites.length}`}>
            <ul className="divide-y divide-border-hairline">
              {invites.map((i) => {
                const label = expiresLabel(i.expires_at, now);
                const role = roleById.get(i.role_id);
                return (
                  <li key={i.id} className="flex flex-wrap items-start gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-ink-primary">{i.email}</p>
                      <p className={`text-[12px] ${label === "Expired" ? "text-status-warning" : "text-ink-tertiary"}`}>
                        {role?.name ?? "Unknown role"} · {label}
                      </p>
                    </div>
                    {role?.assignable && (
                      <div className="flex flex-wrap items-start gap-3">
                        <RenewInviteButton inviteId={i.id} />
                        <ConfirmAction
                          action={revokeInvite}
                          fields={{ invite_id: i.id }}
                          label="Revoke"
                          confirmLabel="Revoke invite"
                          prompt={`Revoke the invite for ${i.email}? The link stops working.`}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        <Card title="Your access">
          <p className="text-[14px] text-ink-secondary">
            You have the <span className="font-semibold text-ink-primary">{ctx.roleName}</span> role
            {isOwner ? ", so you can do everything here." : ctx.permissions.length === 0 ? ": you can see everything but not change anything." : ". You can:"}
          </p>
          {!isOwner && ctx.permissions.length > 0 && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {ctx.permissions.map((p) => (
                <li key={p} className="flex items-start gap-2 text-[13px] text-ink-primary">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
                  {PERMISSION_INFO[p].label}
                </li>
              ))}
            </ul>
          )}
          <a href="/dashboard/team/roles" className="mt-4 inline-block text-[13px] font-medium text-forest hover:underline">
            Compare all roles
          </a>
        </Card>
      </Sheet>
    </div>
  );
}
