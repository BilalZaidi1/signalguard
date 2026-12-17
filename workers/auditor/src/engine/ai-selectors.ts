import { z } from "zod";
import { chatJson, type LlmConfig } from "@signalguard/core";

export const CompiledSelectorSchema = z.object({
  action: z.enum(["click", "fill", "select", "wait", "navigate"]),
  primary_selector: z.string().min(1),
  fallback_selector: z.string().min(1),
  input_value: z.string().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
});

export type CompiledSelector = z.infer<typeof CompiledSelectorSchema>;

interface ResolveSelectorInput {
  llm: LlmConfig;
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
  const attempts = (input.maxRetries ?? 0) + 1;

  const systemPrompt = [
    "You are a Playwright DOM selector compiler for SignalGuard synthetic monitoring.",
    "Given a natural-language user action and a pruned JSON array of visible interactive DOM nodes, output the most resilient CSS or Playwright locator.",
    "Prefer stable attributes (#id, [data-testid], [name], a[href], [aria-label]) over brittle utility classes; each node's cssPath is a selector known to match it.",
    "Never use text or attribute values that change between visits, such as item counts ('Cart 1 Items'), prices or dates.",
    "Never invent selectors that do not match an element in the provided DOM array.",
  ].join(" ");

  const userPrompt = input.failedSelectors
    ? `HEAL BROKEN SELECTOR.\nOriginal step: "${input.naturalDesc}"\nPreviously working primary selector failed: "${input.failedSelectors.primary}"\nFallback selector failed: "${input.failedSelectors.fallback}"\nCurrent visible interactive DOM:\n${input.prunedDomJson}`
    : `CALIBRATE NEW STEP.\nStep instruction: "${input.naturalDesc}"\nCurrent visible interactive DOM:\n${input.prunedDomJson}`;

  for (let i = 0; i < attempts; i++) {
    const raw = await chatJson(input.llm, {
      system: systemPrompt,
      user: userPrompt,
      schemaName: RESPONSE_JSON_SCHEMA.name,
      schema: RESPONSE_JSON_SCHEMA.schema,
      temperature: 0,
    });
    const parsed = CompiledSelectorSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
  }

  return null;
}
