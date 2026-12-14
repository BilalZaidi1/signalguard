import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
  assertPublicHostnameDns,
  normalizeAndValidateTargetUrl,
  SsrfValidationError,
} from "@signalguard/core";
import { getSupabaseServiceClient } from "@/lib/supabase";
import {
  enforcePublicIpRateLimit,
  signStreamToken,
  verifyTurnstileToken,
} from "@/lib/security";

const RequestSchema = z.object({
  target_url: z.string().min(3).max(2048),
  turnstile_token: z.string().optional().default(""),
  region: z.enum(["eu", "us"]).optional().default("eu"),
});

export async function POST(req: NextRequest) {
  const requestId = `req_${nanoid(12)}`;
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "127.0.0.1";

  try {
    const json = await req.json().catch(() => null);
    const parsedBody = RequestSchema.safeParse(json);
    if (!parsedBody.success) {
      return NextResponse.json(
        {
          error: {
            code: "ERR_INVALID_URL",
            message: "Enter a valid public website URL (e.g., https://store.com).",
            request_id: requestId,
          },
        },
        { status: 400, headers: { "X-Request-Id": requestId } }
      );
    }

    const { target_url, turnstile_token, region } = parsedBody.data;

    // 1. Turnstile verification
    const turnstileOk = await verifyTurnstileToken(turnstile_token, clientIp);
    if (!turnstileOk) {
      return NextResponse.json(
        {
          error: {
            code: "ERR_TURNSTILE_FAILED",
            message: "Bot verification failed. Please retry.",
            request_id: requestId,
          },
        },
        { status: 403, headers: { "X-Request-Id": requestId } }
      );
    }

    // 2. IP rate-limit check (5/hr anonymous cap)
    const rl = await enforcePublicIpRateLimit(clientIp, 5);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "ERR_RATE_LIMIT_EXCEEDED",
            message: "Anonymous hourly limit (5 audits/hour) reached. Sign in or retry shortly.",
            request_id: requestId,
          },
        },
        {
          status: 429,
          headers: {
            "X-Request-Id": requestId,
            "X-RateLimit-Limit": "5",
            "X-RateLimit-Remaining": "0",
            "Retry-After": String(rl.retryAfterSec),
          },
        }
      );
    }

    // 3. Syntax & DNS SSRF Pre-Flight Gate
    const normalizedUrl = normalizeAndValidateTargetUrl(target_url);
    await assertPublicHostnameDns(normalizedUrl.hostname);

    // 4. Persist queued audit run (7-day TTL)
    const supabase = getSupabaseServiceClient();
    const publicSlug = nanoid(12);
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();

    const { data: runRow, error: insertError } = await supabase
      .from("audit_runs")
      .insert({
        public_slug: publicSlug,
        target_url: normalizedUrl.toString(),
        proxy_region: region,
        run_type: "free_audit",
        status: "queued",
        expires_at: expiresAt,
      })
      .select("id")
      .single();

    if (insertError || !runRow) {
      throw new Error(insertError?.message || "Failed to enqueue audit run");
    }

    const token = signStreamToken({
      audit_id: runRow.id,
      target_url: normalizedUrl.toString(),
      region,
      ttlSeconds: 120,
    });

    const streamBase =
      process.env.NEXT_PUBLIC_WORKER_STREAM_BASE_URL || "https://stream.signalguard.dev";
    const appBase = process.env.NEXT_PUBLIC_APP_URL || "https://signalguard.dev";

    return NextResponse.json(
      {
        audit_id: runRow.id,
        public_slug: publicSlug,
        status: "queued",
        stream_url: `${streamBase}/v1/audits/${runRow.id}/stream?token=${encodeURIComponent(token)}`,
        report_url: `${appBase}/audit/${publicSlug}`,
      },
      {
        status: 202,
        headers: {
          "X-Request-Id": requestId,
          "X-RateLimit-Limit": "5",
          "X-RateLimit-Remaining": String(rl.remaining),
        },
      }
    );
  } catch (err) {
    if (err instanceof SsrfValidationError) {
      return NextResponse.json(
        {
          error: {
            code: err.code,
            message: err.message,
            request_id: requestId,
          },
        },
        { status: 400, headers: { "X-Request-Id": requestId } }
      );
    }

    return NextResponse.json(
      {
        error: {
          code: "ERR_INTERNAL",
          message: "Unable to initiate audit right now.",
          request_id: requestId,
        },
      },
      { status: 500, headers: { "X-Request-Id": requestId } }
    );
  }
}
