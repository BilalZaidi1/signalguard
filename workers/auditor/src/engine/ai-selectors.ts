import { z } from "zod";

export const CompiledSelectorSchema = z.object({
  action: z.enum(["click", "fill", "select", "wait", "navigate"]),
  primary_selector: z.string().min(1),
  fallback_selector: z.string().min(1),
  input_value: z.string().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
});

export type CompiledSelector = z.infer<typeof CompiledSelectorSchema>;

interface ResolveSelectorInput {
  apiKey: string;
  model?: string;
  naturalDesc: string;
  prunedDomJson: string;
  failedSelectors?: { primary: string; fallback: string };
  maxRetries?: number;
}

const RESPONSE_JSON_SCHEMA = {
  name: "compiled_playwright_step",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["action", "primary_selector", "fallback_selector", "input_value", "confidence"],
    properties: {
      action: { type: "string", enum: ["click", "fill", "select", "wait", "navigate"] },
      primary_selector: { type: "string" },
      fallback_selector: { type: "string" },
      input_value: { type: ["string", "null"] },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
    },
  },
};

export async function resolveSelectorWithGpt(
  input: ResolveSelectorInput
): Promise<CompiledSelector | null> {
  const model = input.model ?? "gpt-6.1-terra";
  const attempts = (input.maxRetries ?? 0) + 1;

  const systemPrompt = [
    "You are a Playwright DOM selector compiler for SignalGuard synthetic monitoring.",
    "Given a natural-language user action and a pruned JSON array of visible interactive DOM nodes, output the most resilient CSS or Playwright locator.",
    "Prefer stable attributes (#id, [data-testid], [name], [aria-label]) over brittle utility classes.",
    "Never invent selectors that do not match an element in the provided DOM array.",
  ].join(" ");

  const userPrompt = input.failedSelectors
    ? `HEAL BROKEN SELECTOR.\nOriginal step: "${input.naturalDesc}"\nPreviously working primary selector failed: "${input.failedSelectors.primary}"\nFallback selector failed: "${input.failedSelectors.fallback}"\nCurrent visible interactive DOM:\n${input.prunedDomJson}`
    : `CALIBRATE NEW STEP.\nStep instruction: "${input.naturalDesc}"\nCurrent visible interactive DOM:\n${input.prunedDomJson}`;

  for (let i = 0; i < attempts; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);

    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${input.apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: {
            type: "json_schema",
            json_schema: RESPONSE_JSON_SCHEMA,
          },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });

      if (!res.ok) continue;
      const body = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = body.choices?.[0]?.message?.content;
      if (!content) continue;

      const parsed = CompiledSelectorSchema.safeParse(JSON.parse(content));
      if (parsed.success) {
        return parsed.data;
      }
    } catch {
      // Timeout or network error; fall through to retry or null
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}
