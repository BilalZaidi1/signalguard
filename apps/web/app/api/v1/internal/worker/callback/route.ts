import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { verifyWorkerCallbackSignature } from "@/lib/security";
import { getSupabaseServiceClient } from "@/lib/supabase";

const CallbackSchema = z.object({
  run_id: z.string().uuid(),
  status: z.enum([
    "passed",
    "warning",
    "failed",
    "waf_blocked",
    "blocked_oos",
    "transient_recovered",
    "error",
  ]),
  health_score: z.number().int().min(0).max(100),
  cmp_detected: z.string().nullable(),
  duration_ms: z.number().int().nonnegative(),
  r2_artifact_key: z.string().optional(),
  consent_results: z.record(z.unknown()),
  findings: z.array(z.unknown()).default([]),
  selector_heal_log: z.array(z.unknown()).optional().default([]),
});

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const ts = req.headers.get("x-sg-timestamp");
  const sig = req.headers.get("x-sg-signature");

  if (!verifyWorkerCallbackSignature(rawBody, ts, sig)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const parsed = CallbackSchema.safeParse(JSON.parse(rawBody));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid callback payload", issues: parsed.error.issues },
      { status: 422 }
    );
  }

  const payload = parsed.data;
  const supabase = getSupabaseServiceClient();

  const { data: updated, error } = await supabase
    .from("audit_runs")
    .update({
      status: payload.status,
      health_score: payload.health_score,
      cmp_detected: payload.cmp_detected,
      duration_ms: payload.duration_ms,
      r2_artifact_key: payload.r2_artifact_key ?? null,
      consent_results: payload.consent_results,
      findings_json: payload.findings,
      selector_heal_log: payload.selector_heal_log,
    })
    .eq("id", payload.run_id)
    .select("id, public_slug, domain_id")
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: "Run record not found" }, { status: 404 });
  }

  if (updated.domain_id) {
    await supabase
      .from("domains")
      .update({
        last_health_score: payload.health_score,
        last_verified_at: new Date().toISOString(),
      })
      .eq("id", updated.domain_id);
  }

  if (updated.public_slug) {
    revalidatePath(`/audit/${updated.public_slug}`);
  }

  return NextResponse.json({ received: true, run_id: updated.id }, { status: 200 });
}
