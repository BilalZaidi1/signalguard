import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { signStatusAccessCookie, verifyStatusPasscode } from "@/lib/crypto";
import { enforcePublicIpRateLimit } from "@/lib/security";
import { getSupabaseServiceClient } from "@/lib/supabase";

const UnlockSchema = z.object({
  passcode: z.string().min(4).max(12),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ workspace_slug: string; client_slug: string }> }
) {
  const { workspace_slug, client_slug } = await context.params;
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  // Brute-force defense: max 10 unlock attempts per hour/window per IP
  const rl = await enforcePublicIpRateLimit(`status_unlock:${clientIp}`, 10);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: { code: "ERR_RATE_LIMIT_EXCEEDED", message: "Too many passcode attempts." } },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const parsed = UnlockSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: { message: "Enter a valid passcode." } }, { status: 400 });
  }

  const supabase = getSupabaseServiceClient();
  const { data: ws } = await supabase
    .from("workspaces")
    .select("id")
    .eq("slug", workspace_slug)
    .maybeSingle();

  if (!ws) {
    return NextResponse.json({ error: { message: "Status page not found." } }, { status: 404 });
  }

  const { data: domain } = await supabase
    .from("domains")
    .select("id, public_status_enabled, status_passcode_hash")
    .eq("workspace_id", ws.id)
    .eq("public_status_slug", client_slug)
    .maybeSingle();

  if (!domain || !domain.public_status_enabled || !domain.status_passcode_hash) {
    return NextResponse.json({ error: { message: "Status page not found." } }, { status: 404 });
  }

  if (!verifyStatusPasscode(parsed.data.passcode, domain.status_passcode_hash)) {
    return NextResponse.json({ error: { message: "Incorrect passcode." } }, { status: 401 });
  }

  const signedToken = signStatusAccessCookie(domain.id, 86_400);
  const res = NextResponse.json({ unlocked: true }, { status: 200 });
  res.cookies.set(`sg_status_access_${domain.id}`, signedToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 86_400,
    path: "/",
  });
  return res;
}
