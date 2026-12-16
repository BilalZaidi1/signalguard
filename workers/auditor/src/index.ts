import { launch } from "@cloudflare/playwright";
import { resolveLlmConfig } from "@signalguard/core";
import { runThreeStateAudit } from "./engine/auditor.ts";
import { calibrateJourney } from "./engine/calibrator.ts";
import { scanSiteForJourneys } from "./engine/site-scanner.ts";
import { handleJourneyQueueBatch, type JourneyQueueJob, type QueueEnv } from "./queue-consumer.ts";

export interface Env extends QueueEnv {
  MYBROWSER: Fetcher;
  /** Optional: when R2 is not enabled, runs still work but keep no raw artifact. */
  ARTIFACTS_BUCKET?: R2Bucket;
  STREAM_TOKEN_SECRET: string;
  INTERNAL_CALLBACK_URL: string;
  INTERNAL_CALLBACK_SECRET: string;
  /** Comma-separated origins allowed to read the SSE stream (the web app's URLs). */
  ALLOWED_ORIGINS?: string;
}

function corsOrigin(request: Request, env: Env): string {
  const allowed = (env.ALLOWED_ORIGINS ?? "https://signalguard.dev")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  const origin = request.headers.get("Origin");
  return origin && allowed.includes(origin) ? origin : allowed[0] ?? "";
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

async function verifyInternalRequest(body: string, ts: string | null, sig: string | null, secret: string): Promise<boolean> {
  if (!ts || !sig || !secret) return false;
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(Math.floor(Date.now() / 1000) - t) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${body}`));
  const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

async function handleCalibrate(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  const ok = await verifyInternalRequest(
    body,
    request.headers.get("X-SG-Timestamp"),
    request.headers.get("X-SG-Signature"),
    env.INTERNAL_CALLBACK_SECRET
  );
  if (!ok) return Response.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });

  let input: { start_url?: unknown; instructions?: unknown; custom_user_agent?: unknown; custom_header?: unknown };
  try {
    input = JSON.parse(body);
  } catch {
    return Response.json({ error: { code: "BAD_JSON" } }, { status: 400 });
  }
  if (typeof input.start_url !== "string" || !Array.isArray(input.instructions) || input.instructions.some((i) => typeof i !== "string")) {
    return Response.json({ error: { code: "BAD_INPUT" } }, { status: 422 });
  }

  let browser: Awaited<ReturnType<typeof launch>>;
  try {
    browser = await launch(env.MYBROWSER);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("browser launch failed", msg);
    return Response.json(
      { status: "error", error: { code: "BROWSER_UNAVAILABLE", detail: msg.slice(0, 300), message: /429|rate/i.test(msg) ? "The browser pool is busy. Try again in a minute." : "Could not start a browser. Try again shortly." } },
      { status: 503 }
    );
  }
  try {
    const result = await calibrateJourney(browser as unknown as import("playwright").Browser, {
      startUrl: input.start_url,
      instructions: input.instructions as string[],
      customUserAgent: typeof input.custom_user_agent === "string" ? input.custom_user_agent : null,
      customHeader:
        input.custom_header && typeof input.custom_header === "object"
          ? (input.custom_header as { key: string; value: string })
          : null,
      llm: resolveLlmConfig(env),
    });
    return Response.json(result);
  } finally {
    await browser.close().catch(() => {});
  }
}

async function handleScanSite(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  const ok = await verifyInternalRequest(
    body,
    request.headers.get("X-SG-Timestamp"),
    request.headers.get("X-SG-Signature"),
    env.INTERNAL_CALLBACK_SECRET
  );
  if (!ok) return Response.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });

  let input: { start_url?: unknown; custom_user_agent?: unknown; custom_header?: unknown };
  try {
    input = JSON.parse(body);
  } catch {
    return Response.json({ error: { code: "BAD_JSON" } }, { status: 400 });
  }
  if (typeof input.start_url !== "string") return Response.json({ error: { code: "BAD_INPUT" } }, { status: 422 });

  let browser: Awaited<ReturnType<typeof launch>>;
  try {
    browser = await launch(env.MYBROWSER);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("browser launch failed", msg);
    return Response.json(
      { status: "error", error: { code: "BROWSER_UNAVAILABLE", detail: msg.slice(0, 300), message: /429|rate/i.test(msg) ? "The browser pool is busy. Try again in a minute." : "Could not start a browser. Try again shortly." } },
      { status: 503 }
    );
  }
  try {
    const result = await scanSiteForJourneys(browser as unknown as import("playwright").Browser, {
      startUrl: input.start_url,
      customUserAgent: typeof input.custom_user_agent === "string" ? input.custom_user_agent : null,
      customHeader:
        input.custom_header && typeof input.custom_header === "object"
          ? (input.custom_header as { key: string; value: string })
          : null,
      llm: resolveLlmConfig(env),
    });
    return Response.json(result);
  } finally {
    await browser.close().catch(() => {});
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/v1/calibrate" && request.method === "POST") {
      return handleCalibrate(request, env);
    }
    if (url.pathname === "/v1/scan-site" && request.method === "POST") {
      return handleScanSite(request, env);
    }
    const match = url.pathname.match(/^\/v1\/audits\/([a-f0-9-]+)\/stream$/i);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": corsOrigin(request, env),
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          Vary: "Origin",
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

          const r2Key = env.ARTIFACTS_BUCKET
            ? `runs/${new Date().toISOString().slice(0, 10)}/${auditId}.json`
            : null;
          if (env.ARTIFACTS_BUCKET && r2Key) {
            await env.ARTIFACTS_BUCKET.put(r2Key, JSON.stringify(report), {
              httpMetadata: { contentType: "application/json" },
            });
          }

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
        "Access-Control-Allow-Origin": corsOrigin(request, env),
        Vary: "Origin",
      },
    });
  },

  async queue(batch: MessageBatch<JourneyQueueJob>, env: Env): Promise<void> {
    await handleJourneyQueueBatch(batch, env);
  },
};
