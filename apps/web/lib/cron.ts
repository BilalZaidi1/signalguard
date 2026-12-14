import type { NextRequest } from "next/server";
import { constantTimeEqualStrings } from "@/lib/crypto";

/** pg_cron calls internal routes with `Authorization: Bearer <CRON_SECRET>`. */
export function isAuthorizedCronRequest(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const header = req.headers.get("authorization") ?? "";
  return constantTimeEqualStrings(header, `Bearer ${secret}`);
}
