// A deterministic stand-in for the selector model. When the model is unavailable, rate-limited
// or answers with nothing, the step goes to the visible element whose own words best match it.

/** One element of the pruned DOM the worker sends to the selector model. */
export interface RuleDomNode {
  tag: string;
  id?: string;
  name?: string;
  type?: string;
  role?: string;
  testid?: string;
  ariaLabel?: string;
  placeholder?: string;
  href?: string;
  text?: string;
  disabled?: boolean;
  cssPath: string;
}

export interface RuleSelector {
  action: "click" | "fill";
  primary_selector: string;
  fallback_selector: string;
  input_value: string | null;
  confidence: "medium";
}

// Words that say nothing about which element a step means.
const GENERIC = new Set([
  "the", "and", "for", "with", "then", "into", "onto", "from", "click", "tap", "press", "button", "link", "open", "select",
  "choose", "fill", "field", "enter", "type", "page", "first", "available", "option", "icon", "your", "our", "this", "that",
  "go", "to", "on", "in", "of", "a", "an", "it", "its", "input", "write", "box",
]);
const FILL_STEP = /^\s*(fill|type|enter|input|write)\b/i;
const EMAIL = /[^\s"'“”]+@[^\s"'“”]+\.[a-z]{2,}/i;
const EMAILS = new RegExp(EMAIL.source, "gi");
const QUOTED = /["“']([^"“”']{1,80})["”']/;
const TEXT_FIELD = new Set(["text", "email", "tel", "search", "password", "number", "url", ""]);

// "cookies" → "cookie", "items" → "item"; the match pattern accepts the plural back.
const stem = (w: string) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function isTextField(n: RuleDomNode): boolean {
  return n.tag === "textarea" || n.tag === "select" || (n.tag === "input" && TEXT_FIELD.has((n.type ?? "").toLowerCase()));
}

/** Picks the element for a plain-English step, or null when nothing on the page clearly matches. */
export function resolveSelectorByRules(instruction: string, nodes: RuleDomNode[]): RuleSelector | null {
  const fill = FILL_STEP.test(instruction);
  // "Fill the your@email.com field with qa@example.com": the value is the address after "with",
  // not the field's own placeholder address.
  const emails = instruction.match(EMAILS) ?? [];
  const afterWith = instruction.match(new RegExp(`\\bwith\\s+(${EMAIL.source})`, "i"))?.[1];
  const emailValue = afterWith ?? emails[emails.length - 1] ?? null;
  const value = fill ? (emailValue ?? instruction.match(QUOTED)?.[1] ?? null) : null;
  const words = [
    ...new Set(
      (instruction.replace(EMAILS, " ").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
        .filter((w) => w.length > 1 && !GENERIC.has(w))
        .map(stem)
    ),
  ];
  // An email goes into an email field even when the step names the field only by its placeholder.
  if (fill && emailValue && !words.includes("email")) words.push("email");
  if (words.length === 0 || (fill && value === null)) return null;
  const patterns = words.map((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(w)}(s|es)?($|[^\\p{L}\\p{N}])`, "iu"));

  let best: RuleDomNode | null = null;
  let bestScore = 0;
  for (const n of nodes) {
    if (n.disabled || !n.cssPath) continue;
    // A fill step needs a text field; a click step must not land in one.
    if (fill !== isTextField(n)) continue;
    const own = `${n.text ?? ""} ${n.ariaLabel ?? ""} ${n.placeholder ?? ""}`;
    const meta = `${n.href ?? ""} ${n.name ?? ""} ${n.id ?? ""} ${n.testid ?? ""}`.replace(/[-_/]/g, " ");
    let score = 0;
    let ownHits = 0;
    patterns.forEach((re, k) => {
      if (re.test(own)) {
        score += k === 0 ? 3 : 2; // the step's first distinctive word is usually its verb or object
        ownHits++;
      } else if (re.test(meta)) score += 1;
    });
    if (fill && emailValue && (n.type ?? "").toLowerCase() === "email") score += 2;
    if (ownHits === 0 && !(fill && score > 0)) continue; // a click needs the element's own words to match
    if (!/[#[.]/.test(n.cssPath)) score -= 0.5; // a bare tag path is the most fragile selector
    if (score > bestScore) {
      best = n;
      bestScore = score;
    }
  }
  if (!best) return null;
  const label = (best.text ?? "").trim();
  const byText = !fill && label && label.length <= 40 && !/["\\]/.test(label) ? `${best.tag}:has-text("${label}")` : best.cssPath;
  return { action: fill ? "fill" : "click", primary_selector: best.cssPath, fallback_selector: byText, input_value: value, confidence: "medium" };
}
