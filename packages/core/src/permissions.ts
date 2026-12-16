/**
 * Workspace permissions (RBAC). The owner always holds every permission; everyone else holds the
 * permissions of their role: a built-in role (Admin, Member, Viewer) or a custom role made in the workspace.
 *
 * Keep in sync with private.all_permissions() and the built-in roles in
 * supabase/migrations/0008_rbac_entitlements_hardening.sql.
 */
export const PERMISSIONS = [
  "domains.manage",
  "domains.delete",
  "journeys.manage",
  "journeys.run",
  "incidents.manage",
  "status_pages.manage",
  "alerts.manage",
  "workspace.manage",
  "billing.manage",
  "team.invite",
  "team.manage",
  "roles.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export interface PermissionInfo {
  label: string;
  description: string;
  /** Completes "Your role can't …" in error messages. */
  denied: string;
}

export const PERMISSION_INFO: Record<Permission, PermissionInfo> = {
  "domains.manage": {
    label: "Add and configure domains",
    description: "Add domains, and set up bot-protection allowlisting and deploy webhooks.",
    denied: "add or configure domains",
  },
  "domains.delete": {
    label: "Delete domains",
    description: "Delete a domain with all its journeys, runs and incidents.",
    denied: "delete domains",
  },
  "journeys.manage": {
    label: "Build and edit journeys",
    description: "Scan sites, build, edit, pause and delete checkout journeys.",
    denied: "build or edit journeys",
  },
  "journeys.run": {
    label: "Run journeys and audits",
    description: "Use Run now on journeys and run 3-state audits.",
    denied: "run journeys or audits",
  },
  "incidents.manage": {
    label: "Handle incidents",
    description: "Resolve, mute and reopen incidents.",
    denied: "resolve, mute or reopen incidents",
  },
  "status_pages.manage": {
    label: "Publish client status pages",
    description: "Turn status pages on or off and set their passcodes.",
    denied: "change client status pages",
  },
  "alerts.manage": {
    label: "Manage alerts",
    description: "Connect Slack, turn email alerts on or off and send test alerts.",
    denied: "change alert settings",
  },
  "workspace.manage": {
    label: "Edit workspace settings",
    description: "Rename the workspace, set the digest schedule and upload the logo.",
    denied: "change workspace settings",
  },
  "billing.manage": {
    label: "Manage billing",
    description: "Choose or change the plan, update the card and download invoices.",
    denied: "manage billing",
  },
  "team.invite": {
    label: "Invite people",
    description: "Send, renew and revoke invites.",
    denied: "invite people",
  },
  "team.manage": {
    label: "Manage members",
    description: "Change people's roles and remove them from the workspace.",
    denied: "change roles or remove people",
  },
  "roles.manage": {
    label: "Manage roles",
    description: "Create, edit and delete custom roles.",
    denied: "create or edit roles",
  },
};

export const PERMISSION_GROUPS: { title: string; permissions: Permission[] }[] = [
  { title: "Monitoring", permissions: ["domains.manage", "domains.delete", "journeys.manage", "journeys.run", "incidents.manage"] },
  { title: "Clients", permissions: ["status_pages.manage"] },
  { title: "Workspace", permissions: ["workspace.manage", "alerts.manage", "billing.manage"] },
  { title: "Team", permissions: ["team.invite", "team.manage", "roles.manage"] },
];

export type SystemRoleKey = "admin" | "member" | "viewer";

export interface SystemRole {
  id: string;
  key: SystemRoleKey;
  name: string;
  description: string;
  permissions: Permission[];
}

export const SYSTEM_ROLES: Record<SystemRoleKey, SystemRole> = {
  admin: {
    id: "00000000-0000-4000-8000-00000000a001",
    key: "admin",
    name: "Admin",
    description: "Everything except billing: domains, journeys, incidents, status pages, settings, alerts, the team and roles.",
    permissions: PERMISSIONS.filter((p) => p !== "billing.manage"),
  },
  member: {
    id: "00000000-0000-4000-8000-00000000a002",
    key: "member",
    name: "Member",
    description: "Adds domains, builds and runs journeys, handles incidents and publishes status pages.",
    permissions: ["domains.manage", "journeys.manage", "journeys.run", "incidents.manage", "status_pages.manage"],
  },
  viewer: {
    id: "00000000-0000-4000-8000-00000000a003",
    key: "viewer",
    name: "Viewer",
    description: "Read-only: sees domains, runs, incidents and reports, and gets alerts.",
    permissions: [],
  },
};

export const OWNER_ROLE_NAME = "Owner";
export const OWNER_DESCRIPTION = "Everything, including billing, and the only one who can transfer ownership.";

/** Names custom roles can't take, so built-in roles stay unambiguous. */
export const RESERVED_ROLE_NAMES = ["owner", "admin", "member", "viewer"];

export const MAX_CUSTOM_ROLES = 20;

export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && (PERMISSIONS as readonly string[]).includes(value);
}

/** Known permissions only, without duplicates, in catalog order. */
export function normalizePermissions(values: readonly unknown[] | null | undefined): Permission[] {
  const set = new Set((values ?? []).filter(isPermission));
  return PERMISSIONS.filter((p) => set.has(p));
}

/** True when every permission in `subset` is also in `superset`. */
export function permissionsWithin(subset: readonly string[], superset: readonly string[]): boolean {
  const allowed = new Set(superset);
  return subset.every((p) => allowed.has(p));
}

/** Permissions held by `superset` but missing from `subset`. */
export function missingPermissions(subset: readonly string[], superset: readonly string[]): Permission[] {
  const held = new Set(subset);
  return normalizePermissions(superset).filter((p) => !held.has(p));
}

export function deniedMessage(permission: Permission): string {
  return `Your role can't ${PERMISSION_INFO[permission].denied}. Ask the workspace owner or an admin.`;
}

/** Validates a custom role name; returns an error message, or null when it's fine. */
export function roleNameError(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 40) return "Use 2–40 characters for the role name.";
  if (RESERVED_ROLE_NAMES.includes(trimmed.toLowerCase())) return `"${trimmed}" is a built-in role. Pick another name.`;
  return null;
}
