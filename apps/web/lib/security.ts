import crypto from "node:crypto";
import { getSupabaseServiceClient } from "./supabase";

export function signStreamToken(payload: {
  audit_id: string;
  target_url: string;
  region: "eu" | "us" | "uk";
  ttlSeconds?: number;
}): string {
  const secret = process.env.STREAM_TOKEN_SECRET;
  if (!secret) throw new Error("Missing STREAM_TOKEN_SECRET");

  const body = {
    audit_id: payload.audit_id,
    target_url: payload.target_url,
    region: payload.region,
    exp: Date.now() + (payload.ttlSeconds ?? 120) * 1000,
  };

  const payloadB64 = Buffer.from(JSON.stringify(body)).toString("base64url");
  const sigB64 = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");

  return `${payloadB64}.${sigB64}`;
}

export function verifyWorkerCallbackSignature(
  rawBody: string,
  timestampHeader: string | null,
  signatureHeader: string | null
): boolean {
  const secret = process.env.INTERNAL_CALLBACK_SECRET;
  if (!secret || !timestampHeader || !signatureHeader) return false;

  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${timestampHeader}.${rawBody}`)
    .digest("hex");

  const actualBuf = Buffer.from(signatureHeader, "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export async function verifyTurnstileToken(token: string, remoteIp: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  // Turnstile is optional: without a secret configured, skip the bot check and rely on the
  // per-IP rate limit. Set TURNSTILE_SECRET_KEY + NEXT_PUBLIC_TURNSTILE_SITE_KEY to enforce it.
  if (!secret) return true;
  if (!token) return false;

  const form = new URLSearchParams({
    secret,
    response: token,
    remoteip: remoteIp,
  });

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { success?: boolean };
  return Boolean(data.success);
}

export async function enforcePublicIpRateLimit(
  rawIp: string,
  maxPerHour = 5
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  const supabase = getSupabaseServiceClient();
  const salt = process.env.RATE_LIMIT_SALT || "sg_rl_v1";
  const ipHash = crypto.createHash("sha256").update(`${salt}:${rawIp}`).digest("hex");

  const now = new Date();
  const hourBucket = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours(), 0, 0)
  );
  const nextHourMs = hourBucket.getTime() + 3600_000;
  const retryAfterSec = Math.max(1, Math.ceil((nextHourMs - now.getTime()) / 1000));

  const { data: existing } = await supabase
    .from("public_rate_limits")
    .select("request_count")
    .eq("ip_hash", ipHash)
    .eq("window_bucket", hourBucket.toISOString())
    .maybeSingle();

  const currentCount = existing?.request_count ?? 0;
  if (currentCount >= maxPerHour) {
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  await supabase.from("public_rate_limits").upsert(
    {
      ip_hash: ipHash,
      window_bucket: hourBucket.toISOString(),
      request_count: currentCount + 1,
    },
    { onConflict: "ip_hash,window_bucket" }
  );

  return {
    allowed: true,
    remaining: Math.max(0, maxPerHour - (currentCount + 1)),
    retryAfterSec,
  };
}

/** Sign a server-to-server request to the auditor worker (same scheme the worker uses for callbacks). */
export function signInternalRequest(rawBody: string): Record<string, string> {
  const secret = process.env.INTERNAL_CALLBACK_SECRET;
  if (!secret) throw new Error("INTERNAL_CALLBACK_SECRET is not set");
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  return { "Content-Type": "application/json", "X-SG-Timestamp": ts, "X-SG-Signature": sig };
}
