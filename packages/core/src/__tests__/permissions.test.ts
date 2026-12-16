import { describe, expect, it } from "vitest";
import {
  PERMISSIONS,
  PERMISSION_GROUPS,
  PERMISSION_INFO,
  SYSTEM_ROLES,
  deniedMessage,
  missingPermissions,
  normalizePermissions,
  permissionsWithin,
  roleNameError,
} from "../index.ts";

describe("permission catalog", () => {
  it("puts every permission in exactly one group, with copy for each", () => {
    const grouped = PERMISSION_GROUPS.flatMap((g) => g.permissions);
    expect([...grouped].sort()).toEqual([...PERMISSIONS].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
    for (const p of PERMISSIONS) {
      expect(PERMISSION_INFO[p].label.length).toBeGreaterThan(3);
      expect(PERMISSION_INFO[p].denied.length).toBeGreaterThan(3);
    }
  });

  it("matches the built-in roles in migration 0008", () => {
    expect(SYSTEM_ROLES.admin.permissions).toEqual(PERMISSIONS.filter((p) => p !== "billing.manage"));
    expect(SYSTEM_ROLES.member.permissions).toEqual(["domains.manage", "journeys.manage", "journeys.run", "incidents.manage", "status_pages.manage"]);
    expect(SYSTEM_ROLES.viewer.permissions).toEqual([]);
    expect(Object.values(SYSTEM_ROLES).map((r) => r.id)).toEqual([
      "00000000-0000-4000-8000-00000000a001",
      "00000000-0000-4000-8000-00000000a002",
      "00000000-0000-4000-8000-00000000a003",
    ]);
  });
});

describe("permission helpers", () => {
  it("normalizes to known permissions in catalog order without duplicates", () => {
    expect(normalizePermissions(["team.invite", "bogus", "domains.manage", "team.invite", 7, null])).toEqual(["domains.manage", "team.invite"]);
    expect(normalizePermissions(undefined)).toEqual([]);
  });

  it("only allows granting permissions the actor holds", () => {
    const member = SYSTEM_ROLES.member.permissions;
    expect(permissionsWithin(["journeys.run"], member)).toBe(true);
    expect(permissionsWithin([], member)).toBe(true);
    expect(permissionsWithin(["journeys.run", "billing.manage"], member)).toBe(false);
    expect(permissionsWithin(SYSTEM_ROLES.admin.permissions, PERMISSIONS)).toBe(true);
    expect(permissionsWithin(PERMISSIONS, SYSTEM_ROLES.admin.permissions)).toBe(false);
  });

  it("lists what a role lacks compared with another", () => {
    expect(missingPermissions(SYSTEM_ROLES.admin.permissions, PERMISSIONS)).toEqual(["billing.manage"]);
    expect(missingPermissions(PERMISSIONS, SYSTEM_ROLES.member.permissions)).toEqual([]);
  });

  it("explains a denied action in plain words", () => {
    expect(deniedMessage("domains.delete")).toBe("Your role can't delete domains. Ask the workspace owner or an admin.");
  });

  it("validates custom role names", () => {
    expect(roleNameError("Client lead")).toBeNull();
    expect(roleNameError(" a ")).toMatch(/2–40/);
    expect(roleNameError("x".repeat(41))).toMatch(/2–40/);
    expect(roleNameError("ADMIN")).toMatch(/built-in/);
    expect(roleNameError("Owner")).toMatch(/built-in/);
  });
});
