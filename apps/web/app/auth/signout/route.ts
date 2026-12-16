import { NextRequest, NextResponse } from "next/server";
import { safeNextPath } from "@/lib/next-path";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  // Switching accounts from an invite link: come back to the same invite after signing in again.
  const next = request.nextUrl.searchParams.get("next");
  const target = next ? `/login?next=${encodeURIComponent(safeNextPath(next))}` : "/";
  return NextResponse.redirect(new URL(target, request.url), { status: 303 });
}
