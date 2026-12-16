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
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", jsonMode: "json_object", timeoutMs: 15_000 },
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

/** One chat call that returns parsed JSON, or null on timeout, HTTP error or unparsable output. */
export async function chatJson(config: LlmConfig, req: ChatJsonRequest): Promise<unknown | null> {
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
    if (!res.ok) return null;
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = body.choices?.[0]?.message?.content;
    return content ? extractJsonObject(content) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
