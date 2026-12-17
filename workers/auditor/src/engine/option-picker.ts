import type { Locator, Page } from "playwright";
import { dismissInterstitials, isClickIntercepted } from "./interstitials.ts";

export interface OptionPickResult {
  /** A size/colour/variant picker was found on the page. */
  found: boolean;
  /** What the options are called on the page ("size", "colour"), or "option". */
  label: string;
  kind: "select" | "click" | null;
  /** For a <select>: the value of the first available option. */
  value: string | null;
  available: number;
  total: number;
  /** The options are radio inputs, so the pick can be checked afterwards. */
  input: boolean;
}

/**
 * Runs inside the page: page.evaluate serialises this function, so it must stay
 * self-contained (no outer helpers or imports).
 *
 * Finds the product's option groups (size, colour, …) next to the main Add to cart button:
 * native selects, radio groups (visible or styled through their label) and clickable swatches.
 * In "mark" mode it tags the first available option of the best group with data-sg-pick="1"
 * so Playwright can click it with real input events. Of the elements that make up an option
 * (the radio, its label, the swatch drawn next to it), the one tagged is the one that actually
 * receives a click at its centre: some stores lay a transparent radio over the visible swatch.
 */
export function optionPickerInPage(mode: "detect" | "mark"): OptionPickResult {
  const OOS = /sold.?out|out.?of.?stock|unavailable|not.?available|notify.?me|unselectable|disabled|\boos\b/i;
  // Whole words only: "wrap" must not catch "size-item-wrapper".
  const NOT_PICKER_WORDS = new Set([
    "ship", "shipping", "deliver", "delivery", "payment", "pay", "gift", "giftwrap", "newsletter", "gender", "country", "currency",
    "language", "locale", "sort", "sortby", "filter", "filters", "rating", "review", "reviews", "search", "qty", "quantity",
    "subscribe", "subscription", "frequency", "consent", "cookie", "cookies", "locator",
  ]);
  const notPicker = (ident: string) =>
    ident.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/).some((w) => NOT_PICKER_WORDS.has(w));
  const LABEL_HINT = /size|colou?r|variant|option|swatch|length|fit|waist|width|style|material|shade|pack|weight|volume|capacity|flavou?r|scent/i;
  const ACTION = /add to|buy|cart|bag|basket|wish|share|review|notify|details|description|shipping|returns|guide|chart|checkout|zoom|play/i;
  const SIZE_TOKEN = /^(x{0,3}s|m|l|x{1,4}l|\d?x[sl]|\d{1,3}([.,]\d)?|one ?size|os|free ?size|petite|tall|regular|small|medium|large|extra ?(small|large))$/i;
  const ADD = /^(add to (cart|bag|basket|trolley)|buy now|in den warenkorb|ajouter au panier|añadir al carrito|aggiungi al carrello|toevoegen aan winkelwagen)/i;
  const EXCLUDED = [
    "header", "footer", "nav", '[role="dialog"]', '[aria-modal="true"]', "#onetrust-consent-sdk", "#CybotCookiebotDialog",
    '[id*="cookie" i]', '[class*="cookie" i]', '[class*="consent" i]', '[class*="recommend" i]', '[class*="related" i]',
    '[class*="upsell" i]', '[class*="cross-sell" i]', '[class*="recently" i]', '[class*="quick" i]', '[class*="mini-cart" i]',
    '[class*="minicart" i]', '[class*="search" i]',
  ].join(", ");

  const clean = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
  // Typed loosely: the worker's types merge HTMLRewriter's Element into the DOM's, which <select> no longer fits.
  // Has a clickable box, even if transparent.
  const hasBox = (el: object | null | undefined): el is HTMLElement => {
    if (!el) return false;
    const r = (el as HTMLElement).getBoundingClientRect();
    const s = window.getComputedStyle(el as HTMLElement);
    return r.width >= 4 && r.height >= 4 && s.visibility !== "hidden" && s.display !== "none";
  };
  const isShown = (el: object | null | undefined): el is HTMLElement => hasBox(el) && window.getComputedStyle(el as HTMLElement).opacity !== "0";
  const classOf = (el: Pick<Element, "getAttribute">) => (typeof (el as HTMLElement).className === "string" ? (el as HTMLElement).className : el.getAttribute("class") ?? "");
  const flagsUnavailable = (el: Element | null | undefined): boolean => {
    if (!el) return false;
    if ((el as HTMLInputElement).disabled === true || el.getAttribute("aria-disabled") === "true") return true;
    for (const a of ["instock", "data-instock", "data-in-stock", "data-available", "data-orderable", "data-selectable"]) {
      const v = el.getAttribute(a);
      if (v !== null && /^(false|0|no)$/i.test(v.trim())) return true;
    }
    for (const a of ["data-unavailable", "data-soldout", "data-sold-out", "data-oos"]) if (el.getAttribute(a) === "true") return true;
    return OOS.test(classOf(el)) || OOS.test(el.getAttribute("title") ?? "") || OOS.test(el.getAttribute("aria-label") ?? "");
  };
  const labelNear = (container: Element, fallback: string): string => {
    for (const attr of ["data-attr", "data-option-name", "data-option", "data-name", "aria-label"]) {
      const v = container.getAttribute(attr) ?? container.closest(`[${attr}]`)?.getAttribute(attr) ?? "";
      if (v && v.length <= 24 && LABEL_HINT.test(v)) return clean(v).toLowerCase();
    }
    const nodes = [container.closest("fieldset")?.querySelector("legend"), ...Array.from(container.querySelectorAll("legend, label, [class*='label' i], [class*='title' i]")).slice(0, 8), container.previousElementSibling];
    for (const n of nodes) {
      const t = clean(n?.textContent).split(":")[0]!.trim();
      if (t && t.length <= 20 && LABEL_HINT.test(t)) return t.toLowerCase();
    }
    const m = fallback.match(LABEL_HINT);
    return m ? m[0].toLowerCase() : "option";
  };

  // target: what is drawn on screen; candidates: every element that may take the click, best first.
  type Option = { target: HTMLElement; candidates: HTMLElement[]; input: HTMLInputElement | null; available: boolean; value: string | null; text: string };
  type Group = { label: string; kind: "select" | "click"; near: boolean; options: Option[] };
  const groups: Group[] = [];

  const addBtn = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]')).find(
    (b) => isShown(b) && !b.closest(EXCLUDED) && ADD.test(clean((b as HTMLElement).innerText || (b as HTMLInputElement).value))
  );
  const scope =
    addBtn?.closest('form, [class*="product-detail" i], [class*="product-info" i], [class*="product__info" i], [class*="productView" i], [class*="pdp" i], [class*="product-main" i], main') ?? null;
  const isNear = (el: Element) => !scope || scope.contains(el);

  // 1. Native selects.
  for (const sel of Array.from(document.querySelectorAll("select"))) {
    if (!isShown(sel) || sel.closest(EXCLUDED)) continue;
    const forLabel = sel.id ? clean(document.querySelector(`label[for="${CSS.escape(sel.id)}"]`)?.textContent) : "";
    const ident = `${sel.name} ${sel.id} ${classOf(sel)} ${sel.getAttribute("aria-label") ?? ""} ${forLabel}`;
    if (notPicker(ident)) continue;
    const opts = Array.from(sel.options).filter((o) => o.value && !/^(select|choose|pick|please|--|—)/i.test(clean(o.text)));
    if (opts.length === 0) continue;
    groups.push({
      label: forLabel && forLabel.length <= 20 && LABEL_HINT.test(forLabel) ? forLabel.split(":")[0]!.trim().toLowerCase() : labelNear(sel.parentElement ?? sel, ident),
      kind: "select",
      near: isNear(sel),
      options: opts.map((o) => ({
        target: sel,
        candidates: [sel],
        input: null,
        value: o.value,
        text: clean(o.text),
        available: !o.disabled && !OOS.test(o.text) && !flagsUnavailable(o),
      })),
    });
  }

  // 2. Radio groups, clicked through the input itself or the label/swatch drawn over it.
  // Group by name and by the nearest option-group wrapper: some stores reuse one name ("options")
  // for every product on the page, including "complete the look" products further down.
  const GROUP_WRAPPER = 'fieldset, [data-attr], [data-option-name], [data-option-index], [data-product-attribute], [role="radiogroup"], variant-radios, [class*="swatch" i], [class*="variant" i]';
  const wrapperIds = new Map<Element, number>();
  const byName = new Map<string, HTMLInputElement[]>();
  for (const r of Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"]'))) {
    if (r.closest(EXCLUDED)) continue;
    const wrapper = r.closest(GROUP_WRAPPER);
    if (wrapper && !wrapperIds.has(wrapper)) wrapperIds.set(wrapper, wrapperIds.size + 1);
    const key = `${r.name || classOf(r.parentElement?.parentElement ?? r)}|${wrapper ? wrapperIds.get(wrapper) : 0}`;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key)!.push(r);
  }
  for (const [name, inputs] of byName) {
    let container: Element = inputs[0]!.parentElement ?? inputs[0]!;
    while (container.parentElement && !inputs.every((i) => container.contains(i))) container = container.parentElement;
    const ident = `${name.split("|")[0]} ${classOf(container)} ${container.getAttribute("data-attr") ?? ""}`;
    if (notPicker(ident)) continue;
    const options: Option[] = [];
    for (const input of inputs) {
      const byFor = input.id ? document.querySelector(`label[for="${CSS.escape(input.id)}"]`) : null;
      const parent = input.parentElement;
      const candidates = [input, byFor, input.closest("label"), input.nextElementSibling, parent && parent.children.length <= 3 ? parent : null].filter(
        (c, i, all): c is HTMLElement => hasBox(c) && all.indexOf(c) === i
      );
      const target = candidates.find(isShown);
      if (!target) continue; // nothing drawn on screen: not an option a shopper can pick
      const text = clean(target === input ? input.value : target.innerText) || clean(input.value);
      options.push({ target, candidates, input, value: null, text, available: !flagsUnavailable(input) && !flagsUnavailable(target) && !flagsUnavailable(parent) });
    }
    if (options.length > 0) groups.push({ label: labelNear(container, ident), kind: "click", near: isNear(container), options });
  }

  // 3. Clickable swatches without inputs (buttons, list items, role=radio/option).
  const CONTAINERS = '[data-option-name], [data-attr], [data-option-index], [role="radiogroup"], [role="listbox"], [class*="swatch" i], [class*="variant" i], [class*="size-selector" i], [class*="sizes" i]';
  const OPTION = 'button, a, li, [role="radio"], [role="option"], [class*="swatch-option" i], [class*="swatch-element" i]';
  const found: { container: Element; options: HTMLElement[] }[] = [];
  for (const c of Array.from(document.querySelectorAll(CONTAINERS))) {
    if (c.closest(EXCLUDED) || c.querySelector('input[type="radio"], select')) continue;
    if (notPicker(`${classOf(c)} ${c.getAttribute("data-attr") ?? ""} ${c.getAttribute("data-option-name") ?? ""}`)) continue;
    let opts = Array.from(c.querySelectorAll<HTMLElement>(OPTION)).filter((o) => {
      if (!isShown(o)) return false;
      const t = clean(o.innerText);
      if (ACTION.test(t) || ACTION.test(o.getAttribute("aria-label") ?? "")) return false;
      return (t.length > 0 && t.length <= 12) || Boolean(o.getAttribute("aria-label") || o.getAttribute("data-value") || o.getAttribute("title"));
    });
    opts = opts.filter((o) => !opts.some((other) => other !== o && o.contains(other)));
    if (opts.length >= 2) found.push({ container: c, options: opts });
  }
  for (const f of found) {
    if (found.some((g) => g !== f && f.container.contains(g.container))) continue; // keep the innermost group
    groups.push({
      label: labelNear(f.container, classOf(f.container)),
      kind: "click",
      near: isNear(f.container),
      options: f.options.map((o) => ({
        target: o,
        candidates: [o],
        input: null,
        value: null,
        text: clean(o.innerText) || clean(o.getAttribute("aria-label")) || clean(o.getAttribute("data-value")),
        available: !flagsUnavailable(o) && !flagsUnavailable(o.closest("li")),
      })),
    });
  }

  const score = (g: Group) =>
    (/size/i.test(g.label) ? 6 : 0) + (g.label !== "option" ? 2 : 0) + (g.near ? 3 : 0) + (g.options.length >= 2 ? 2 : 0) + (g.options.some((o) => o.available) ? 1 : 0);
  groups.sort((a, b) => score(b) - score(a));
  // Detecting for a plan needs real evidence: a named group (size, colour…) or options that read like sizes.
  const credible = (g: Group) => g.label !== "option" || g.options.filter((o) => SIZE_TOKEN.test(o.text)).length * 2 >= g.options.length;
  const best = groups.find((g) => credible(g) && g.options.length >= (mode === "detect" ? 2 : 1));

  document.querySelectorAll("[data-sg-pick], [data-sg-pick-input]").forEach((e) => {
    e.removeAttribute("data-sg-pick");
    e.removeAttribute("data-sg-pick-input");
  });
  if (!best) return { found: false, label: "option", kind: null, value: null, available: 0, total: 0, input: false };
  const pick = best.options.find((o) => o.available) ?? null;
  if (mode === "mark" && pick) {
    // Tag the element a real click at its centre reaches.
    pick.target.scrollIntoView({ block: "center", inline: "nearest" });
    const receives = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return Boolean(hit && (hit === el || el.contains(hit)));
    };
    (pick.candidates.find(receives) ?? pick.target).setAttribute("data-sg-pick", "1");
    pick.input?.setAttribute("data-sg-pick-input", "1");
  }
  return {
    found: true,
    label: best.label,
    kind: best.kind,
    value: pick?.value ?? null,
    available: best.options.filter((o) => o.available).length,
    total: best.options.length,
    input: Boolean(pick?.input),
  };
}

export class OptionsSoldOutError extends Error {}

/** Detects the picker without touching the page. */
export async function detectOptionPicker(page: Page): Promise<OptionPickResult> {
  return page.evaluate(optionPickerInPage, "detect" as const);
}

/**
 * Selects the first in-stock option (size, colour, …) with real input events.
 * Throws OptionsSoldOutError when every option is sold out, and a plain Error when no picker is found.
 */
export async function selectFirstAvailableOption(page: Page): Promise<OptionPickResult> {
  // A newsletter popup over the page would swallow the click.
  await dismissInterstitials(page);
  const r = await page.evaluate(optionPickerInPage, "mark" as const);
  if (!r.found) throw new Error("No size or option picker was found on the page.");
  if (r.available === 0) throw new OptionsSoldOutError(`Every ${r.label} is sold out on this page.`);
  const loc = page.locator('[data-sg-pick="1"]').first();
  try {
    if (r.kind === "select") await loc.selectOption(r.value ?? "", { timeout: 6_000 });
    else {
      await clickOption(page, loc);
      if (r.input) await ensurePickedRadioChecked(page);
    }
  } finally {
    await page
      .evaluate(() =>
        document.querySelectorAll("[data-sg-pick], [data-sg-pick-input]").forEach((e) => {
          e.removeAttribute("data-sg-pick");
          e.removeAttribute("data-sg-pick-input");
        })
      )
      .catch(() => {});
  }
  // Variant changes often re-render the buy box over the network.
  await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
  return r;
}

async function clickOption(page: Page, loc: Locator): Promise<void> {
  try {
    await loc.click({ timeout: 4_000 });
    return;
  } catch (err) {
    // A popup that opened late can sit over the picker: close it and try once more.
    if (isClickIntercepted(err) && (await dismissInterstitials(page, loc))) {
      try {
        await loc.click({ timeout: 3_000 });
        return;
      } catch {
        // fall through
      }
    }
  }
  // Last resort: click the element itself rather than whatever is drawn over that spot.
  await loc.evaluate((el) => (el as HTMLElement).click());
}

/**
 * A radio that is still on the page after the click must be checked. If the store re-rendered the
 * picker in response (common: the variant is fetched over the network), the old input is gone and
 * the click evidently registered.
 */
async function ensurePickedRadioChecked(page: Page): Promise<void> {
  await page.waitForTimeout(400);
  const state = () =>
    page
      .evaluate(() => {
        const el = document.querySelector<HTMLInputElement>('[data-sg-pick-input="1"]');
        if (!el) return "gone";
        if (el.checked) return "checked";
        const shown = el.closest("label") ?? el.parentElement;
        const marker = `${shown?.className ?? ""} ${shown?.getAttribute("aria-checked") ?? ""} ${shown?.getAttribute("aria-pressed") ?? ""}`;
        return /\b(is-)?(selected|active|checked|current)\b|\btrue\b/i.test(marker) ? "checked" : "unchecked";
      })
      .catch(() => "gone");
  if ((await state()) !== "unchecked") return;
  const input = page.locator('[data-sg-pick-input="1"]').first();
  await input.evaluate((el) => (el as HTMLInputElement).click()).catch(() => {});
  await page.waitForTimeout(300);
  if ((await state()) !== "unchecked") return;
  await input
    .evaluate((el) => {
      const radio = el as HTMLInputElement;
      radio.checked = true;
      radio.dispatchEvent(new Event("input", { bubbles: true }));
      radio.dispatchEvent(new Event("change", { bubbles: true }));
    })
    .catch(() => {});
}
