import { launch } from "@cloudflare/playwright";
import { runThreeStateAudit } from "./engine/auditor.ts";
import { handleJourneyQueueBatch, type JourneyQueueJob, type QueueEnv } from "./queue-consumer.ts";

export interface Env extends QueueEnv {
  MYBROWSER: Fetcher;
  ARTIFACTS_BUCKET: R2Bucket;
  STREAM_TOKEN_SECRET: string;
  INTERNAL_CALLBACK_URL: string;
  INTERNAL_CALLBACK_SECRET: string;
}

async function verifyStreamToken(
  token: string | null,
  auditId: string,
  secret: string
): Promise<{ targetUrl: string; region: "eu" | "us" | "uk" } | null> {
  if (!token) return null;
  const [payloadB64, sigB64] = token.split(".");
  if (!payloadB64 || !sigB64) return null;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );

  const sigBytes = Uint8Array.from(atob(sigB64.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
    c.charCodeAt(0)
  );
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    new TextEncoder().encode(payloadB64)
  );
  if (!valid) return null;

  const decoded = JSON.parse(atob(payloadB64.replace(/-/g, "+").replace(/_/g, "/"))) as {
    audit_id: string;
    target_url: string;
    region: "eu" | "us" | "uk";
    exp: number;
  };

  if (decoded.audit_id !== auditId || Date.now() > decoded.exp) return null;
  return { targetUrl: decoded.target_url, region: decoded.region };
}

async function signWorkerCallback(body: string, secret: string): Promise<Record<string, string>> {
  const ts = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${body}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return {
    "Content-Type": "application/json",
    "X-SG-Timestamp": ts,
    "X-SG-Signature": hex,
  };
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/v1\/audits\/([a-f0-9-]+)\/stream$/i);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "https://signalguard.dev",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
        },
      });
    }

    if (!match?.[1] || request.method !== "GET") {
      return new Response("Not Found", { status: 404 });
    }

    const auditId = match[1];
    const verified = await verifyStreamToken(
      url.searchParams.get("token"),
      auditId,
      env.STREAM_TOKEN_SECRET
    );
    if (!verified) {
      return new Response("Unauthorized stream token", { status: 401 });
    }

    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();

    const writeEvent = async (event: string, data: unknown) => {
      await writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
    };

    ctx.waitUntil(
      (async () => {
        const browser = await launch(env.MYBROWSER);
        try {
          const report = await runThreeStateAudit(browser as unknown as import("playwright").Browser, {
            targetUrl: verified.targetUrl,
            region: verified.region,
            onPhase: (phase) => {
              void writeEvent("phase", phase);
            },
          });

          const r2Key = `runs/${new Date().toISOString().slice(0, 10)}/${auditId}.json`;
          await env.ARTIFACTS_BUCKET.put(r2Key, JSON.stringify(report), {
            httpMetadata: { contentType: "application/json" },
          });

          const callbackPayload = JSON.stringify({
            run_id: auditId,
            r2_artifact_key: r2Key,
            ...report,
          });
          const headers = await signWorkerCallback(callbackPayload, env.INTERNAL_CALLBACK_SECRET);
          await fetch(env.INTERNAL_CALLBACK_URL, {
            method: "POST",
            headers,
            body: callbackPayload,
          });

          await writeEvent("result", {
            audit_id: auditId,
            status: report.status,
            health_score: report.health_score,
            duration_ms: report.duration_ms,
          });
        } catch (err) {
          await writeEvent("error", {
            code: "ERR_AUDIT_TIMEOUT",
            message: err instanceof Error ? err.message : "Audit failed unexpectedly.",
          });
        } finally {
          await browser.close().catch(() => {});
          await writer.close().catch(() => {});
        }
      })()
    );

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "Access-Control-Allow-Origin": "https://signalguard.dev",
      },
    });
  },

  async queue(batch: MessageBatch<JourneyQueueJob>, env: Env): Promise<void> {
    await handleJourneyQueueBatch(batch, env);
  },
};
