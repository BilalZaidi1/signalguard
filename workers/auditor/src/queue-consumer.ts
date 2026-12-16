import { launch } from "@cloudflare/playwright";
import { resolveLlmConfig, type BaselineAssertion } from "@signalguard/core";
import { runScheduledJourney, type JourneyStep } from "./engine/journey-runner.ts";

export interface JourneyQueueJob {
  run_id: string;
  parent_run_id?: string | null;
  journey_id: string;
  domain_id: string;
  workspace_id: string;
  start_url: string;
  steps: JourneyStep[];
  assertions: BaselineAssertion[];
  custom_user_agent?: string | null;
  custom_header?: { key: string; value: string } | null;
  is_confirmation_retry: boolean;
}

export interface QueueEnv {
  MYBROWSER: Fetcher;
  /** Optional: when R2 is not enabled, runs still work but keep no raw artifact. */
  ARTIFACTS_BUCKET?: R2Bucket;
  RETRY_QUEUE: Queue<JourneyQueueJob>;
  OPENAI_API_KEY?: string;
  LLM_PROVIDER?: string;
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
  INTERNAL_CALLBACK_URL: string;
  INTERNAL_CALLBACK_SECRET: string;
}

async function signAndPostCallback(env: QueueEnv, payload: Record<string, unknown>): Promise<void> {
  const body = JSON.stringify(payload);
  const ts = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.INTERNAL_CALLBACK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${body}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");

  const res = await fetch(env.INTERNAL_CALLBACK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SG-Timestamp": ts,
      "X-SG-Signature": hex,
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`Callback failed with HTTP ${res.status}`);
  }
}

type LaunchedBrowser = Awaited<ReturnType<typeof launch>>;

export async function handleJourneyQueueBatch(
  batch: MessageBatch<JourneyQueueJob>,
  env: QueueEnv
): Promise<void> {
  // One browser per batch (each run still gets a fresh context): launching is the scarce,
  // rate-limited part of Browser Rendering, so reuse it across the batch's messages.
  let browser: LaunchedBrowser | null = null;

  try {
    for (const message of batch.messages) {
      const job = message.body;

      if (!browser || !browser.isConnected()) {
        try {
          browser = await launch(env.MYBROWSER);
        } catch {
          // Browser pool busy or out of quota: try this message again in a minute.
          browser = null;
          message.retry({ delaySeconds: 60 });
          continue;
        }
      }

      try {
        await runJob(browser, job, env);
        message.ack();
      } catch {
        // Transient infra failure: let the queue retry it (then the dead-letter queue).
        message.retry({ delaySeconds: 30 });
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

async function runJob(browser: LaunchedBrowser, job: JourneyQueueJob, env: QueueEnv): Promise<void> {
  const result = await runScheduledJourney(browser as unknown as import("playwright").Browser, {
    startUrl: job.start_url,
    steps: job.steps,
    assertions: job.assertions,
    customUserAgent: job.custom_user_agent,
    customHeader: job.custom_header,
    llm: resolveLlmConfig(env),
  });

  const r2Key = env.ARTIFACTS_BUCKET
    ? `journeys/${new Date().toISOString().slice(0, 10)}/${job.run_id}.json`
    : null;
  if (env.ARTIFACTS_BUCKET && r2Key) {
    await env.ARTIFACTS_BUCKET.put(r2Key, JSON.stringify(result), {
      httpMetadata: { contentType: "application/json" },
    });
  }

  const common = {
    run_id: job.run_id,
    journey_id: job.journey_id,
    cmp_detected: null,
    duration_ms: result.duration_ms,
    r2_artifact_key: r2Key,
    consent_results: { step_events: result.step_events, console_errors: result.console_errors },
    findings: result.violations,
    selector_heal_log: result.selector_heal_log,
    updated_steps: result.updated_steps,
  };

  const isFailureNeedingRetry =
    (result.status === "failed" || result.status === "warning") && !job.is_confirmation_retry;

  if (isFailureNeedingRetry) {
    // Never alert on run #1: re-run it in a clean session 60 s later and decide then.
    const retryRunId = crypto.randomUUID();
    await signAndPostCallback(env, {
      ...common,
      status: result.status,
      awaiting_confirmation: true,
      health_score: result.status === "failed" ? 40 : 75,
      next_retry_run_id: retryRunId,
    });

    await env.RETRY_QUEUE.send(
      {
        ...job,
        run_id: retryRunId,
        parent_run_id: job.run_id,
        steps: result.updated_steps ?? job.steps,
        is_confirmation_retry: true,
      },
      { delaySeconds: 60 }
    );
    return;
  }

  // Run #1 passed / was blocked, or this is run #2 (confirmed failure or transient recovery).
  await signAndPostCallback(env, {
    ...common,
    parent_run_id: job.parent_run_id ?? null,
    is_confirmation_retry: job.is_confirmation_retry,
    status: result.status,
    awaiting_confirmation: false,
    health_score: result.status === "passed" ? 100 : result.status === "warning" ? 75 : 35,
  });
}
