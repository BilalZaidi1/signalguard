import { NextRequest, NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { safeNextPath } from "@/lib/next-path";
import { createSupabaseServerClient } from "@/lib/supabase-server";

const TYPES = new Set<EmailOtpType>(["email", "invite", "recovery", "email_change"]);

/** Uses a one-time email link (posted from /auth/confirm) and signs the person in. */
export async function POST(request: NextRequest) {
  const origin = request.nextUrl.origin;
  // Only our own confirm page may post here (stops someone signing you into their account).
  const sentFrom = request.headers.get("origin");
  if ((sentFrom && sentFrom !== origin) || request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.redirect(`${origin}/login?error=link`, 303);
  }

  const form = await request.formData().catch(() => null);
  const tokenHash = String(form?.get("token_hash") ?? "");
  const type = String(form?.get("type") ?? "") as EmailOtpType;
  const next = safeNextPath(String(form?.get("next") ?? ""));

  if (tokenHash && TYPES.has(type)) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(`${origin}${next}`, 303);
  }
  return NextResponse.redirect(`${origin}/login?error=link`, 303);
}
