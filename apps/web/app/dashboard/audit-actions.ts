"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { track } from "@/lib/analytics";
import { hostnameOf } from "@/lib/audit-report";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { contextWith } from "@/lib/workspace";

const SLUG = /^[A-Za-z0-9_-]{6,40}$/;

/**
 * Moves a free report from the public scanner into the current workspace. It then follows the
 * workspace's run history (90 or 180 days on paid plans) instead of the 7-day free window,
 * and links to the matching domain when the workspace monitors it. The first save wins.
 */
export async function claimFreeAudit(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  if (!SLUG.test(slug)) redirect("/dashboard/audit");
  const { ctx, error } = await contextWith("journeys.run");
  if (error) redirect(`/dashboard/audit/${slug}?claim=denied`);

  const service = getSupabaseServiceClient();
  const { data: run } = await service
    .from("audit_runs")
    .select("id, target_url, workspace_id, run_type, expires_at")
    .eq("public_slug", slug)
    .maybeSingle();
  if (!run) redirect("/dashboard/audit");
  if (run.workspace_id === ctx.workspace.id) redirect(`/dashboard/audit/${slug}`);
  if (run.workspace_id || run.run_type !== "free_audit") redirect(`/audit/${slug}`);
  if (run.expires_at && new Date(run.expires_at).getTime() < Date.now()) redirect(`/dashboard/audit/${slug}?claim=expired`);

  const host = hostnameOf(run.target_url).replace(/^www\./, "");
  const { data: domain } = await service
    .from("domains")
    .select("id")
    .eq("workspace_id", ctx.workspace.id)
    .in("hostname", [host, `www.${host}`])
    .limit(1)
    .maybeSingle();

  const { data: moved } = await service
    .from("audit_runs")
    .update({ workspace_id: ctx.workspace.id, domain_id: domain?.id ?? null, run_type: "manual", expires_at: null })
    .eq("id", run.id)
    .is("workspace_id", null)
    .eq("run_type", "free_audit")
    .select("id")
    .maybeSingle();
  if (!moved) redirect(`/audit/${slug}`);

  await track("report_claimed", { workspaceId: ctx.workspace.id, properties: { matched_domain: Boolean(domain) } });
  revalidatePath(`/audit/${slug}`);
  revalidatePath("/dashboard/audit");
  redirect(`/dashboard/audit/${slug}?saved=1`);
}
