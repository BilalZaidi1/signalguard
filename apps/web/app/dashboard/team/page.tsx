import { PLAN_LIMITS, ROLE_DESCRIPTIONS, ROLE_LABELS, type WorkspaceRole } from "@signalguard/core";
import { leaveWorkspace, removeMember, revokeInvite, transferOwnership } from "@/app/dashboard/team-actions";
import { ConfirmAction, InviteForm, RenewInviteButton, RoleSelect } from "@/components/dashboard/team";
import { Badge, Card, PageHeader, SegmentedBar, Sheet, primaryButton } from "@/components/dashboard/ui";
import { isEmailConfigured } from "@/lib/email";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Team — SignalGuard" };

interface MemberRow {
  user_id: string;
  email: string | null;
  role: WorkspaceRole;
  joined_at: string;
}

interface InviteRow {
  id: string;
  email: string;
  role: "admin" | "member";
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
  const { workspace, user, role, isOwner, canManage } = await getWorkspaceContext();
  const plan = PLAN_LIMITS[workspace.plan_tier];
  const service = getSupabaseServiceClient();
  const [{ data: memberData }, { data: inviteData }] = await Promise.all([
    service.rpc("get_workspace_members", { p_workspace_id: workspace.id }),
    canManage
      ? service
          .from("workspace_invites")
          .select("id, email, role, expires_at")
          .eq("workspace_id", workspace.id)
          .is("accepted_at", null)
          .is("revoked_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as InviteRow[] }),
  ]);
  const members = (memberData ?? []) as MemberRow[];
  const invites = (inviteData ?? []) as InviteRow[];
  const now = Date.now();
  const openInvites = invites.filter((i) => new Date(i.expires_at).getTime() > now).length;
  const used = members.length + openInvites;
  const teamPlan = plan.seats > 1;
  const full = used >= plan.seats;

  return (
    <div>
      <PageHeader title="Team" subtitle="Invite teammates and choose what each person can change." />
      <Sheet className="max-w-4xl space-y-3">
        {leave === "owner" && (
          <p className="rounded-[14px] bg-status-warning-bg px-4 py-3 text-[13px] text-status-warning">
            The owner can't leave the workspace. Make someone else the owner first.
          </p>
        )}
        {transferred && (
          <p className="rounded-[14px] bg-status-healthy-bg px-4 py-3 text-[13px] text-status-healthy">Ownership transferred. You're now an admin.</p>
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
            {canManage ? (
              <>
                <InviteForm disabled={full} />
                {full && <p className="mt-2 text-[13px] text-ink-secondary">Every seat is taken. Remove someone or revoke an invite to invite someone else.</p>}
                {!isEmailConfigured() && (
                  <p className="mt-3 text-[12px] text-ink-tertiary">Email isn't set up on this deployment yet, so copy each invite link and send it yourself.</p>
                )}
              </>
            ) : (
              <p className="text-[13px] text-ink-secondary">Only owners and admins can invite people.</p>
            )}
          </Card>
        ) : (
          <Card title="Bring your team">
            <p className="max-w-xl text-[14px] text-ink-secondary">
              Teams are on the Agency plan ({PLAN_LIMITS.agency.seats} seats) and the Scale plan ({PLAN_LIMITS.scale.seats} seats). Everyone gets their own
              sign-in and alerts, and you choose who can change settings.
            </p>
            {isOwner ? (
              <a href="/dashboard/billing" className={`${primaryButton} mt-4`}>
                Compare plans
              </a>
            ) : (
              <p className="mt-3 text-[13px] text-ink-tertiary">Ask the workspace owner to upgrade.</p>
            )}
          </Card>
        )}

        <Card title={`Members · ${members.length}`}>
          <ul className="divide-y divide-border-hairline">
            {members.map((m) => {
              const isYou = m.user_id === user.id;
              const email = m.email ?? "Unknown user";
              return (
                <li key={m.user_id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage-soft text-[13px] font-semibold text-forest" aria-hidden="true">
                    {initials(m.email)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-ink-primary">
                      {email}
                      {isYou && <span className="ml-1.5 font-normal text-ink-tertiary">(you)</span>}
                    </p>
                    <p className="text-[12px] text-ink-tertiary">Joined {dateFmt.format(new Date(m.joined_at))}</p>
                  </div>
                  {canManage && m.role !== "owner" && !isYou ? (
                    <RoleSelect userId={m.user_id} role={m.role} email={email} />
                  ) : (
                    <Badge value={ROLE_LABELS[m.role]} tone={m.role} />
                  )}
                  <div className="flex w-full flex-wrap justify-end gap-3 sm:w-auto">
                    {isOwner && m.role !== "owner" && (
                      <ConfirmAction
                        action={transferOwnership}
                        fields={{ user_id: m.user_id }}
                        label="Make owner"
                        confirmLabel="Transfer ownership"
                        prompt={`Make ${email} the owner? They'll manage billing, and you'll become an admin.`}
                        tone="neutral"
                      />
                    )}
                    {canManage && m.role !== "owner" && !isYou && (
                      <ConfirmAction
                        action={removeMember}
                        fields={{ user_id: m.user_id }}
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

        {canManage && invites.length > 0 && (
          <Card title={`Invites · ${invites.length}`}>
            <ul className="divide-y divide-border-hairline">
              {invites.map((i) => {
                const label = expiresLabel(i.expires_at, now);
                return (
                  <li key={i.id} className="flex flex-wrap items-start gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-ink-primary">{i.email}</p>
                      <p className={`text-[12px] ${label === "Expired" ? "text-status-warning" : "text-ink-tertiary"}`}>
                        {ROLE_LABELS[i.role]} · {label}
                      </p>
                    </div>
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
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        <Card title="Roles">
          <dl className="grid gap-3 sm:grid-cols-3">
            {(["owner", "admin", "member"] as const).map((r) => (
              <div key={r} className={`rounded-[16px] p-4 ${r === role ? "bg-sage-soft" : "bg-subtle"}`}>
                <dt className="text-[14px] font-semibold text-ink-primary">
                  {ROLE_LABELS[r]}
                  {r === role && <span className="ml-1.5 text-[12px] font-normal text-ink-secondary">your role</span>}
                </dt>
                <dd className="mt-1 text-[13px] text-ink-secondary">{ROLE_DESCRIPTIONS[r]}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </Sheet>
    </div>
  );
}
