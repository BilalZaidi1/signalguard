import { NextResponse } from "next/server";
import { planAuthEmails, sendEmailHookPayloadSchema, verifyStandardWebhook } from "@signalguard/core";
import { renderAuthEmail } from "@/lib/auth-emails";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { safeNextPath } from "@/lib/next-path";

/**
 * Supabase Auth "Send Email" hook. Supabase calls this instead of sending sign-in, sign-up,
 * invite and email-change emails itself; we render them in the SignalGuard layout and send
 * them through Resend. Signed with Standard Webhooks (secret in SEND_EMAIL_HOOK_SECRET).
 * Supabase gives the whole call 5 seconds, retries included.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hookError(status: number, message: string, retryable = false) {
  return NextResponse.json(
    { error: { http_code: status, message } },
    { status, headers: retryable ? { "retry-after": "true" } : undefined }
  );
}

export async function POST(request: Request) {
  const secret = process.env.SEND_EMAIL_HOOK_SECRET;
  if (!secret) return hookError(500, "Sign-in emails aren't set up yet.");

  const body = await request.text();
  if (body.length > 64_000) return hookError(413, "Payload too large.");
  const valid = await verifyStandardWebhook({
    secret,
    id: request.headers.get("webhook-id"),
    timestamp: request.headers.get("webhook-timestamp"),
    signature: request.headers.get("webhook-signature"),
    body,
  });
  if (!valid) return hookError(401, "Invalid signature.");

  let payload;
  try {
    payload = sendEmailHookPayloadSchema.parse(JSON.parse(body));
  } catch {
    return hookError(400, "Unexpected payload.");
  }
  if (!isEmailConfigured()) return hookError(500, "Sign-in emails aren't set up yet.");

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  const emails = planAuthEmails(payload, { appUrl, safeNext: safeNextPath }).filter((e) => e.to);
  const webhookId = request.headers.get("webhook-id") ?? "";

  const results = await Promise.all(
    emails.map((email, i) => {
      const rendered = renderAuthEmail(email);
      return sendEmail({
        to: [rendered.to],
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: `auth-hook/${webhookId}/${i}`,
        timeoutMs: 3_500,
      });
    })
  );
  const failed = results.find((r) => !r.ok);
  if (failed) {
    console.error("send-email hook: delivery failed", failed.error);
    return hookError(failed.retryable ? 503 : 500, "We couldn't send the email. Try again in a minute.", failed.retryable);
  }
  return NextResponse.json({});
}
