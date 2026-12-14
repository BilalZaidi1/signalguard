import type { Page } from "playwright";

export interface PrunedDomNode {
  tag: string;
  id: string | null;
  name: string | null;
  role: string | null;
  testid: string | null;
  ariaLabel: string | null;
  placeholder: string | null;
  text: string;
  disabled: boolean;
  cssPath: string;
}

export async function extractPrunedInteractiveDom(
  page: Page,
  maxChars = 12_000
): Promise<string> {
  const nodes = await page.evaluate((limit: number) => {
    const selector =
      'a, button, input, select, textarea, [role="button"], [role="link"], [onclick]';
    const elements = Array.from(document.querySelectorAll(selector));
    const results: PrunedDomNode[] = [];
    let charCount = 2; // opening/closing array brackets

    function buildCssPath(el: Element): string {
      if (el.id && /^[A-Za-z][\w-]*$/.test(el.id)) {
        return `#${el.id}`;
      }
      const testId = el.getAttribute("data-testid") || el.getAttribute("data-test");
      if (testId) {
        return `${el.tagName.toLowerCase()}[data-testid="${testId.replace(/"/g, '\\"')}"]`;
      }
      const nameAttr = el.getAttribute("name");
      if (nameAttr) {
        return `${el.tagName.toLowerCase()}[name="${nameAttr.replace(/"/g, '\\"')}"]`;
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
          const sameTagSiblings = Array.from(parentEl.children).filter(
            (c) => c.tagName === curr!.tagName
          );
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

    for (const el of elements) {
      const htmlEl = el as HTMLElement;
      const rect = htmlEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const style = window.getComputedStyle(htmlEl);
      if (style.visibility === "hidden" || style.display === "none") continue;

      const text = (htmlEl.innerText || htmlEl.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80);

      const item: PrunedDomNode = {
        tag: el.tagName.toLowerCase(),
        id: el.id || null,
        name: el.getAttribute("name"),
        role: el.getAttribute("role"),
        testid: el.getAttribute("data-testid") || el.getAttribute("data-test"),
        ariaLabel: el.getAttribute("aria-label"),
        placeholder: el.getAttribute("placeholder"),
        text,
        disabled:
          (el as HTMLButtonElement).disabled === true ||
          el.getAttribute("aria-disabled") === "true",
        cssPath: buildCssPath(el),
      };

      const serializedLen = JSON.stringify(item).length + 1;
      if (charCount + serializedLen > limit) break;
      results.push(item);
      charCount += serializedLen;
    }

    return JSON.stringify(results);
  }, maxChars);

  return nodes;
}
