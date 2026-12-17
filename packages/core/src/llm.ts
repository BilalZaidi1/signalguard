// Provider-agnostic JSON chat calls. OpenAI, Groq and OpenRouter all expose the
// OpenAI chat-completions format, so one client covers them; only the base URL,
// default model and JSON mode differ.

export type LlmProvider = "openai" | "groq" | "openrouter";

export interface LlmConfig {
  provider: LlmProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  /** json_schema = strict structured output (OpenAI). json_object = schema described in the prompt. */
  jsonMode: "json_schema" | "json_object";
  timeoutMs: number;
}

const PRESETS: Record<LlmProvider, Omit<LlmConfig, "apiKey" | "provider">> = {
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-6.1-terra", jsonMode: "json_schema", timeoutMs: 8_000 },
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b", jsonMode: "json_object", timeoutMs: 15_000 },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "meta-llama/llama-3.3-70b-instruct:free", jsonMode: "json_object", timeoutMs: 20_000 },
};

export type LlmEnv = Partial<
  Record<"LLM_PROVIDER" | "LLM_API_KEY" | "LLM_BASE_URL" | "LLM_MODEL" | "OPENAI_API_KEY", string | undefined>
>;

/** Reads LLM_* settings, falling back to OPENAI_API_KEY. Returns null when no key is configured. */
export function resolveLlmConfig(env: LlmEnv): LlmConfig | null {
  const raw = (env.LLM_PROVIDER ?? "").trim().toLowerCase();
  const provider: LlmProvider = raw === "groq" || raw === "openrouter" ? raw : "openai";
  const apiKey = (env.LLM_API_KEY || (provider === "openai" ? env.OPENAI_API_KEY : "") || "").trim();
  if (!apiKey) return null;
  const preset = PRESETS[provider];
  return {
    provider,
    apiKey,
    baseUrl: (env.LLM_BASE_URL || preset.baseUrl).replace(/\/+$/, ""),
    model: env.LLM_MODEL || preset.model,
    jsonMode: preset.jsonMode,
    timeoutMs: preset.timeoutMs,
  };
}

/** Pulls the first JSON object out of a reply that may be wrapped in prose or code fences. */
export function extractJsonObject(content: string): unknown {
  const trimmed = content.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end <= start) throw new Error("No JSON object in model reply");
    return JSON.parse(trimmed.slice(start, end + 1));
  }
}

export interface ChatJsonRequest {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  temperature?: number;
}

type ChatOutcome = { ok: true; value: unknown } | { ok: false; retryAfterMs: number | null };

/** Seconds to wait from a 429: Retry-After, else the provider's token or request reset ("7.66s", "1m2s"). */
export function retryAfterMs(headers: Headers): number | null {
  const ra = headers.get("retry-after");
  if (ra && /^\d+(\.\d+)?$/.test(ra.trim())) return Math.ceil(Number(ra) * 1000);
  const reset = headers.get("x-ratelimit-reset-tokens") ?? headers.get("x-ratelimit-reset-requests");
  const m = reset?.trim().match(/^(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?(?:(\d+)ms)?$/);
  if (!reset || !m || (!m[1] && !m[2] && !m[3])) return null;
  return Math.ceil(Number(m[1] ?? 0) * 60_000 + Number(m[2] ?? 0) * 1000 + Number(m[3] ?? 0));
}

async function chatOnce(config: LlmConfig, req: ChatJsonRequest): Promise<ChatOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  const system =
    config.jsonMode === "json_object"
      ? `${req.system}\n\nRespond with a single JSON object only, no prose, matching this JSON Schema:\n${JSON.stringify(req.schema)}`
      : req.system;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };
  if (config.provider === "openrouter") {
    headers["X-Title"] = "SignalGuard";
  }
  try {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers,
      body: JSON.stringify({
        model: config.model,
        temperature: req.temperature ?? 0,
        response_format:
          config.jsonMode === "json_schema"
            ? { type: "json_schema", json_schema: { name: req.schemaName, strict: true, schema: req.schema } }
            : { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: req.user },
        ],
      }),
    });
    if (!res.ok) {
      const wait = res.status === 429 ? retryAfterMs(res.headers) ?? 5_000 : null;
      console.warn(JSON.stringify({ event: "llm_http_error", provider: config.provider, model: config.model, status: res.status, retry_after_ms: wait }));
      return { ok: false, retryAfterMs: wait };
    }
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = body.choices?.[0]?.message?.content;
    return content ? { ok: true, value: extractJsonObject(content) } : { ok: false, retryAfterMs: null };
  } catch (err) {
    console.warn(JSON.stringify({ event: "llm_call_failed", provider: config.provider, model: config.model, error: err instanceof Error ? err.name : "unknown" }));
    return { ok: false, retryAfterMs: null };
  } finally {
    clearTimeout(timer);
  }
}

/** Longest rate-limit pause worth waiting out inside a browser run. */
export const MAX_LLM_RATE_LIMIT_WAIT_MS = 15_000;

/**
 * One chat call that returns parsed JSON, or null on timeout, HTTP error or unparsable output.
 * A rate-limited call (HTTP 429, common on free tiers that cap tokens per minute) is retried once
 * after the wait the provider asks for, when that wait is short.
 */
export async function chatJson(config: LlmConfig, req: ChatJsonRequest): Promise<unknown | null> {
  const first = await chatOnce(config, req);
  if (first.ok) return first.value;
  if (first.retryAfterMs === null || first.retryAfterMs > MAX_LLM_RATE_LIMIT_WAIT_MS) return null;
  await new Promise((r) => setTimeout(r, first.retryAfterMs! + 250));
  const second = await chatOnce(config, req);
  return second.ok ? second.value : null;
}
