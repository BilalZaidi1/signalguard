import type { Page } from "playwright";

export interface PrunedDomNode {
  tag: string;
  id?: string;
  name?: string;
  type?: string;
  role?: string;
  testid?: string;
  ariaLabel?: string;
  placeholder?: string;
  /** Link path, so the model can tell the cart link from a menu link. */
  href?: string;
  text: string;
  disabled?: boolean;
  cssPath: string;
}

// Words that say nothing about which element a step means.
const STOP_WORDS = new Set([
  "the", "and", "for", "with", "then", "into", "onto", "from", "click", "tap", "press", "button", "link", "open", "select",
  "choose", "fill", "field", "enter", "type", "page", "first", "available", "option", "icon",
]);

/** The step's distinctive words ("Click the Add to Bag button" → add, bag), without test email addresses. */
export function instructionKeywords(instruction: string): string[] {
  const words = instruction.toLowerCase().replace(/\S+@\S+/g, " ").match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter((w) => w.length > 2 && !STOP_WORDS.has(w)))];
}

/**
 * Visible interactive elements as compact JSON for the selector model. Elements that share
 * words with the step come first, so on pages with huge menus the button the step means is
 * never cut off by the size limit.
 */
export async function extractPrunedInteractiveDom(page: Page, maxChars = 12_000, instruction = ""): Promise<string> {
  const keywords = instructionKeywords(instruction);
  return page.evaluate(
    ({ limit, words }: { limit: number; words: string[] }) => {
      const selector = 'a, button, input, select, textarea, [role="button"], [role="link"], [role="radio"], [role="option"], [onclick]';
      const elements = Array.from(document.querySelectorAll(selector)).slice(0, 2500);

      function buildCssPath(el: Element): string {
        if (el.id && /^[A-Za-z][\w-]*$/.test(el.id)) {
          return `#${el.id}`;
        }
        const testId = el.getAttribute("data-testid") || el.getAttribute("data-test");
        if (testId) {
          return `${el.tagName.toLowerCase()}[data-testid="${testId.replace(/"/g, '\\"')}"]`;
        }
        const nameAttr = el.getAttribute("name");
        const tag = el.tagName.toLowerCase();
        if (nameAttr && document.querySelectorAll(`${tag}[name="${CSS.escape(nameAttr)}"]`).length === 1) {
          return `${tag}[name="${nameAttr.replace(/"/g, '\\"')}"]`;
        }
        // A class used by this element only ("button.add-to-cart-global"), skipping layout utilities.
        const unique = Array.from(el.classList).find(
          (c) =>
            /^[A-Za-z][\w-]{2,40}$/.test(c) &&
            !/^(btn|button|active|selected|show|hidden|visible|disabled|d-|col-|row|flex|grid|p[xytblr]?-|m[xytblr]?-|text-|bg-|w-|h-|js-)/.test(c) &&
            document.querySelectorAll(`${tag}.${CSS.escape(c)}`).length === 1
        );
        if (unique) return `${tag}.${CSS.escape(unique)}`;
        // Links: every element with the same destination does the same thing, so the href is enough.
        const hrefAttr = tag === "a" ? el.getAttribute("href") : null;
        if (hrefAttr && hrefAttr.length <= 80 && !/^(#|javascript:)/i.test(hrefAttr) && !/["\\\n]/.test(hrefAttr)) {
          return `a[href="${hrefAttr}"]`;
        }
        const aria = el.getAttribute("aria-label");
        if (aria && aria.length <= 60 && document.querySelectorAll(`${tag}[aria-label="${CSS.escape(aria)}"]`).length === 1) {
          return `${tag}[aria-label="${aria.replace(/"/g, '\\"')}"]`;
        }
        if (nameAttr) {
          return `${tag}[name="${nameAttr.replace(/"/g, '\\"')}"]`;
        }
        const parts: string[] = [];
        let curr: Element | null = el;
        let depth = 0;
        while (curr && curr.nodeType === 1 && depth < 4) {
          let seg = curr.tagName.toLowerCase();
          if (curr.id && /^[A-Za-z][\w-]*$/.test(curr.id)) {
            parts.unshift(`#${curr.id}`);
            break;
          }
          const parentEl: Element | null = curr.parentElement;
          if (parentEl) {
            const sameTagSiblings = Array.from(parentEl.children).filter((c) => c.tagName === curr!.tagName);
            if (sameTagSiblings.length > 1) {
              const idx = sameTagSiblings.indexOf(curr) + 1;
              seg += `:nth-of-type(${idx})`;
            }
          }
          parts.unshift(seg);
          curr = parentEl;
          depth += 1;
        }
        return parts.join(" > ");
      }

      const candidates: { node: Record<string, unknown>; score: number; index: number }[] = [];
      elements.forEach((el, index) => {
        const htmlEl = el as HTMLElement;
        const rect = htmlEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const style = window.getComputedStyle(htmlEl);
        if (style.visibility === "hidden" || style.display === "none") return;

        const input = el as HTMLInputElement;
        const isButtonInput = el.tagName === "INPUT" && ["submit", "button", "reset"].includes(input.type);
        const text = (htmlEl.innerText || htmlEl.textContent || (isButtonInput ? input.value : "") || "").replace(/\s+/g, " ").trim().slice(0, 80);
        let href = "";
        if (el.tagName === "A") {
          try {
            const u = new URL((el as HTMLAnchorElement).href);
            href = `${u.pathname}${u.search}`.slice(0, 60);
          } catch {
            href = "";
          }
        }
        const node: Record<string, unknown> = { tag: el.tagName.toLowerCase() };
        const put = (k: string, v: string | null | undefined) => {
          if (v) node[k] = v.slice(0, 60);
        };
        put("id", el.id);
        put("name", el.getAttribute("name"));
        if (el.tagName === "INPUT") put("type", input.type);
        put("role", el.getAttribute("role"));
        put("testid", el.getAttribute("data-testid") || el.getAttribute("data-test"));
        put("ariaLabel", el.getAttribute("aria-label"));
        put("placeholder", el.getAttribute("placeholder"));
        put("href", href);
        node.text = text;
        if ((el as HTMLButtonElement).disabled === true || el.getAttribute("aria-disabled") === "true") node.disabled = true;
        node.cssPath = buildCssPath(el);

        const hay = `${text} ${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("name") ?? ""} ${el.id} ${href} ${el.getAttribute("title") ?? ""} ${el.getAttribute("class") ?? ""}`.toLowerCase();
        const score = words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0);
        candidates.push({ node, score, index });
      });

      // Step-relevant elements first, then document order.
      candidates.sort((a, b) => b.score - a.score || a.index - b.index);
      const out: Record<string, unknown>[] = [];
      let charCount = 2;
      for (const c of candidates) {
        const len = JSON.stringify(c.node).length + 1;
        if (charCount + len > limit) {
          if (c.score > 0) continue; // a long relevant node may not fit; shorter ones still can
          break;
        }
        out.push(c.node);
        charCount += len;
      }
      return JSON.stringify(out);
    },
    { limit: maxChars, words: keywords }
  );
}
