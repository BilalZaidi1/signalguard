import type { Locator, Page } from "playwright";
import { ADD_TO_CART_SOURCE, CHOOSE_OPTION_SOURCE } from "@signalguard/core";
import { dismissInterstitials, isClickIntercepted } from "./interstitials.ts";

export interface OptionPickResult {
  /** A size/colour/variant picker was found on the page. */
  found: boolean;
  /** What the options are called on the page ("size", "colour"), or "option". */
  label: string;
  /** "dropdown": a "Select a size" button that opens the list of options (tagged data-sg-pick-trigger). */
  kind: "select" | "click" | "dropdown" | null;
  /** For a <select>: the value of the first available option. */
  value: string | null;
  available: number;
  total: number;
  /** The options are radio inputs, so the pick can be checked afterwards. */
  input: boolean;
  /** Option groups near the Add to cart button (size and length, say), counting this one. */
  groups: number;
  /** With debug: every group considered, best first. */
  debug?: string[];
}

export interface OptionPickerArgs {
  /**
   * detect: look only. mark: tag the first available option of the best group. mark-unselected: the
   * same, but skip groups where an option is already chosen (the second group of a size + length product).
   */
  mode: "detect" | "mark" | "mark-unselected";
  /** Words of a "Select a size" button (CHOOSE_OPTION_SOURCE). */
  choose: string;
  /** Words of an Add to cart button in any language (ADD_TO_CART_SOURCE). */
  add: string;
  /** In mark mode: skip this many available options of the group (try the next size when a combination is sold out). */
  skip?: number;
  /** Options drawn in a dialog or popover (a dropdown that was just opened) count too. */
  allowDialogs?: boolean;
  /** Describe every group considered (diagnostics). */
  debug?: boolean;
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
export function optionPickerInPage(arg: OptionPickerArgs): OptionPickResult {
  const mode = arg.mode;
  const marking = mode !== "detect";
  const CHOOSE = new RegExp(arg.choose, "iu");
  const ADD = new RegExp(arg.add, "iu");
  const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");
  const OOS = /sold.?out|out.?of.?stock|unavailable|not.?available|notify.?me|unselectable|disabled|unorderable|(not|non).?orderable|no.?stock|\boos\b|ausverkauft|agotado|esaurito|épuisé|epuise|uitverkocht|wyprzedan|slutsåld|udsolgt|utsolgt|loppuunmyyty|vyprodáno|vyprodano|esgotado|tükendi|benachrichtig|m'avertir|me prévenir|avertissez|avísame|avisame|avvisami|houd me op de hoogte|powiadom|bevaka|meddela mig|giv mig besked|gi meg beskjed|ilmoita minulle/i;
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
  const EXCLUDED = [
    "header", "footer", "nav", ...(arg.allowDialogs ? [] : ['[role="dialog"]', '[aria-modal="true"]']), "#onetrust-consent-sdk", "#CybotCookiebotDialog",
    '[id*="cookie" i]', '[class*="cookie" i]', '[class*="consent" i]', '[class*="recommend" i]', '[class*="related" i]',
    '[class*="upsell" i]', '[class*="cross-sell" i]', '[class*="recently" i]', '[class*="quick" i]', '[class*="mini-cart" i]',
    '[class*="minicart" i]', '[class*="search" i]',
  ].join(", ");
  /** Inside an excluded area. The page root never counts: stores put words like "cookie" in <html> and <body> classes. */
  const excluded = (el: Element) => {
    for (let a: Element | null = el; a && a !== document.body && a !== document.documentElement; a = a.parentElement) if (a.matches(EXCLUDED)) return true;
    return false;
  };
  /** Words that name a size option in an aria-label ("Waist size 32", "Größe M"). */
  const SIZE_WORD = /\b(size|sizes|waist|length|inseam|größe|grosse|taille|pointure|talla|taglia|misura|maat|rozmiar|storlek|størrelse|koko|velikost|tamanho|beden|размер)\b/i;

  const clean = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
  /** "Select a size", "-- Choose --", "Sélectionner une taille": the empty first entry of a select. */
  const isPlaceholder = (t: string | null | undefined) => {
    const v = fold(clean(t)).toLowerCase();
    return /^(select|choose|pick|please|--|—|-|bitte)/.test(v) || CHOOSE.test(v);
  };
  /** Words naming an option without text: a colour swatch's value, title or image. */
  const valueOf = (el: Element) =>
    clean(
      el.getAttribute("aria-label") ||
        el.getAttribute("data-attr-value") ||
        el.getAttribute("data-option-value") ||
        el.getAttribute("data-value") ||
        el.getAttribute("title") ||
        el.querySelector("[data-attr-value]")?.getAttribute("data-attr-value") ||
        el.querySelector("img[alt]")?.getAttribute("alt")
    );
  /** "All", "Alle", "Tous": a filter over the options (shade families), never an option itself. */
  const FILTER_ALL = /^(all|alle|alles|tous|toutes|todos|todas|tutti|tutte|allt|kaikki|wszystkie|tudo)$/i;
  const QTY = /quantity|qty|increase|decrease|increment|decrement|menge|anzahl|quantite|quantité|cantidad|quantità|aantal|ilość|antal|plus|minus/i;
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
  /** Class names that describe a state, without Tailwind variants such as "disabled:opacity-50" (styles for a state, not the state). */
  const stateClasses = (el: Element) => classOf(el).split(/\s+/).filter((t) => !t.includes(":")).join(" ");
  const flagsUnavailable = (el: Element | null | undefined): boolean => {
    if (!el) return false;
    if ((el as HTMLInputElement).disabled === true || el.getAttribute("aria-disabled") === "true") return true;
    for (const a of ["instock", "data-instock", "data-in-stock", "data-available", "data-orderable", "data-selectable"]) {
      const v = el.getAttribute(a);
      if (v !== null && /^(false|0|no)$/i.test(v.trim())) return true;
    }
    for (const a of ["data-unavailable", "data-soldout", "data-sold-out", "data-oos"]) if (el.getAttribute(a) === "true") return true;
    for (const a of ["data-stock-status", "data-availability", "data-stock", "data-inventory-status", "data-status"]) {
      const v = el.getAttribute(a);
      if (v && OOS.test(v)) return true;
    }
    return OOS.test(stateClasses(el)) || OOS.test(el.getAttribute("title") ?? "") || OOS.test(el.getAttribute("aria-label") ?? "");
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
    // A heading a level or two up, before the wrapper that holds the options ("Size" above a row of buttons).
    for (let a: Element | null = container.parentElement, i = 0; a && a !== document.body && i < 2; a = a.parentElement, i++) {
      const prev = a.previousElementSibling as HTMLElement | null;
      const t = clean((prev?.innerText ?? prev?.textContent ?? "").split("\n")[0]).split(":")[0]!.trim();
      if (t && t.length <= 20 && LABEL_HINT.test(t)) return t.toLowerCase();
      const own = clean((a.firstElementChild as HTMLElement | null)?.innerText?.split("\n")[0]).split(":")[0]!.trim();
      if (own && own.length <= 20 && LABEL_HINT.test(own) && !a.firstElementChild?.contains(container)) return own.toLowerCase();
    }
    const m = fallback.match(LABEL_HINT);
    return m ? m[0].toLowerCase() : "option";
  };

  // target: what is drawn on screen; candidates: every element that may take the click, best first.
  type Option = { target: HTMLElement; candidates: HTMLElement[]; input: HTMLInputElement | null; available: boolean; value: string | null; text: string };
  type Group = { label: string; kind: "select" | "click"; near: boolean; options: Option[]; container: Element | null; chosen: boolean };
  const isChosen = (el: Element | null | undefined): boolean => {
    if (!el) return false;
    if ((el as HTMLInputElement).checked === true) return true;
    for (const a of ["aria-checked", "aria-pressed", "aria-selected", "aria-current"]) if (el.getAttribute(a) === "true") return true;
    return /(^|[\s_-])(is-)?(selected|active|checked|current|chosen)([\s_-]|$)/i.test(stateClasses(el));
  };
  const groups: Group[] = [];

  // Real buttons, or custom elements and divs drawn as one (a "button" or "btn" class token, no real button inside).
  const buttonLike = (b: Element) =>
    b.matches('button, input[type="submit"], [role="button"]') ||
    (!b.closest('button, a, [role="button"]') &&
      !b.querySelector('button, a, [role="button"]') &&
      classOf(b).split(/\s+/).some((t) => /^(button|btn)(-[a-z0-9]+)*$/i.test(t)));
  const addBtn = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"], [class*="button" i], [class*="btn" i]')).find((b) => {
    // The button's own class doesn't count (script hooks such as js-can-trigger-upsell), only its surroundings.
    if (!buttonLike(b) || !isShown(b) || (b.parentElement && excluded(b.parentElement)) || /quick/i.test(String((b as HTMLElement).className))) return false;
    const t = fold(clean((b as HTMLElement).innerText || (b as HTMLInputElement).value)).toLowerCase();
    return ADD.test(t) || CHOOSE.test(t);
  });
  const scope =
    addBtn?.closest('form, [class*="product-detail" i], [class*="product-info" i], [class*="product__info" i], [class*="productView" i], [class*="pdp" i], [class*="product-main" i], main') ?? null;
  /** A few levels up from the Add to cart button: its buy box, whatever the theme calls it. */
  const nearAddButton = (el: Element) => {
    let a: Element | null = addBtn?.parentElement ?? null;
    for (let i = 0; a && a !== document.body && i < 6; i++, a = a.parentElement) if (a.contains(el)) return true;
    return false;
  };
  const isNear = (el: Element) => !scope || scope.contains(el) || nearAddButton(el);

  // 1. Native selects.
  for (const sel of Array.from(document.querySelectorAll("select"))) {
    if (!isShown(sel) || excluded(sel)) continue;
    const forLabel = sel.id ? clean(document.querySelector(`label[for="${CSS.escape(sel.id)}"]`)?.textContent) : "";
    const ident = `${sel.name} ${sel.id} ${classOf(sel)} ${sel.getAttribute("aria-label") ?? ""} ${forLabel}`;
    if (notPicker(ident)) continue;
    const opts = Array.from(sel.options).filter((o) => o.value && !isPlaceholder(o.text));
    if (opts.length === 0) continue;
    groups.push({
      label: forLabel && forLabel.length <= 20 && LABEL_HINT.test(forLabel) ? forLabel.split(":")[0]!.trim().toLowerCase() : labelNear(sel.parentElement ?? sel, ident),
      kind: "select",
      near: isNear(sel),
      container: sel,
      chosen: Boolean(sel.value) && !isPlaceholder(sel.selectedOptions[0]?.text) && opts.some((o) => o.value === sel.value),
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
    if (excluded(r)) continue;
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
      const grand = parent?.parentElement ?? null;
      const candidates = [
        input,
        byFor,
        input.closest("label"),
        input.nextElementSibling,
        parent && parent.children.length <= 3 ? parent : null,
        grand && grand.children.length <= 3 ? grand : null,
      ].filter((c, i, all): c is HTMLElement => hasBox(c) && all.indexOf(c) === i);
      // A transparent radio laid over the swatch is still what takes the click.
      const target = candidates.find(isShown) ?? (hasBox(input) ? input : undefined);
      if (!target) continue; // nothing drawn on screen: not an option a shopper can pick
      const shownText = candidates.map((c) => (c === input ? "" : clean(c.innerText))).find((t) => t.length > 0 && t.length <= 24) ?? "";
      const value = clean(input.value);
      const text = shownText || (value && !/^(https?:|\/)/i.test(value) ? value : "") || valueOf(input) || clean(input.id);
      options.push({
        target,
        candidates,
        input,
        value: null,
        text,
        available: !flagsUnavailable(input) && !flagsUnavailable(target) && !flagsUnavailable(parent) && !candidates.some((c) => c !== input && c.querySelector("[data-stock-status]") && flagsUnavailable(c.querySelector("[data-stock-status]"))),
      });
    }
    if (options.length > 0) {
      groups.push({ label: labelNear(container, ident), kind: "click", near: isNear(container), options, container, chosen: inputs.some((i) => i.checked) });
    }
  }

  // 3. Clickable swatches without inputs (buttons, list items, role=radio/option).
  const CONTAINERS = '[data-option-name], [data-attr], [data-option-index], [role="radiogroup"], [role="listbox"], [class*="swatch" i], [class*="variant" i], [class*="size-selector" i], [class*="sizes" i]';
  const OPTION = 'button, a, li, [role="radio"], [role="option"], [class*="swatch-option" i], [class*="swatch-element" i]';
  const found: { container: Element; options: HTMLElement[] }[] = [];
  for (const c of Array.from(document.querySelectorAll(CONTAINERS))) {
    if (excluded(c) || c.querySelector('input[type="radio"], select')) continue;
    if (notPicker(`${classOf(c)} ${c.getAttribute("data-attr") ?? ""} ${c.getAttribute("data-option-name") ?? ""}`)) continue;
    let opts = Array.from(c.querySelectorAll<HTMLElement>(OPTION)).filter((o) => {
      if (!isShown(o)) return false;
      const t = clean(o.innerText);
      if (ACTION.test(t) || ACTION.test(o.getAttribute("aria-label") ?? "")) return false;
      // Quantity steppers ("−", "+") and similar controls are not options.
      if (/^[-−–+×x]$/i.test(t) || QTY.test(`${o.getAttribute("aria-label") ?? ""} ${classOf(o)} ${o.getAttribute("name") ?? ""}`)) return false;
      return (t.length > 0 && t.length <= 14) || valueOf(o).length > 0;
    });
    opts = opts.filter((o) => !opts.some((other) => other !== o && o.contains(other)));
    // Filters ("All", "Fair", "Medium") and the options themselves often share one wrapper: split the
    // options by the element that holds them (going up past one-child wrappers such as <li>).
    const holderOf = (o: Element) => {
      let p = o.parentElement;
      while (p && p !== c && p.children.length === 1) p = p.parentElement;
      return p ?? c;
    };
    const byHolder = new Map<Element, HTMLElement[]>();
    for (const o of opts) byHolder.set(holderOf(o), [...(byHolder.get(holderOf(o)) ?? []), o]);
    const parts = byHolder.size > 1 ? Array.from(byHolder.entries()) : [[c, opts] as [Element, HTMLElement[]]];
    for (const [holder, part] of parts) {
      if (part.length < 2) continue;
      if (part.some((o) => FILTER_ALL.test(fold(clean(o.innerText))))) continue; // a filter row, not options
      if (found.some((f) => f.container === holder)) continue; // nested containers find the same options
      found.push({ container: holder, options: part });
    }
  }
  for (const f of found) {
    if (found.some((g) => g !== f && f.container !== g.container && f.container.contains(g.container))) continue; // keep the innermost group
    // Wrappers split off a container keep the container's name ("swatch", "size").
    const named = f.container.closest(CONTAINERS) ?? f.container;
    groups.push({
      label: labelNear(f.container, `${classOf(f.container)} ${classOf(named)} ${named.getAttribute("data-attr") ?? ""}`),
      kind: "click",
      near: isNear(f.container),
      container: f.container,
      chosen: f.options.some((o) => isChosen(o) || isChosen(o.closest("li"))),
      options: f.options.map((o) => ({
        target: o,
        candidates: [o],
        input: null,
        value: null,
        text: clean(o.innerText) || valueOf(o),
        available:
          !flagsUnavailable(o) &&
          !flagsUnavailable(o.closest("li")) &&
          !flagsUnavailable(o.querySelector("[data-stock-status]")) &&
          !flagsUnavailable(o.querySelector('[class*="swatch" i], [data-attr-value]')),
      })),
    });
  }

  // 4. Size buttons without a telling container (hashed class names): buttons whose words read like a
  // size ("M", "32", aria-label "Waist size 32"), grouped by their parent.
  const covered = new Set<Element>(groups.flatMap((g) => g.options.flatMap((o) => o.candidates)));
  const byParent = new Map<Element, HTMLElement[]>();
  for (const b of Array.from(document.querySelectorAll<HTMLElement>('button, [role="radio"], [role="option"], a[data-value], li[data-value], [data-value][tabindex]'))) {
    if (covered.has(b) || !isShown(b) || excluded(b)) continue;
    const t = clean(b.innerText);
    const aria = clean(b.getAttribute("aria-label"));
    const sizeLike = (t.length > 0 && t.length <= 14 && SIZE_TOKEN.test(t.split(/\s+/)[0] ?? "")) || (aria.length <= 40 && SIZE_WORD.test(aria));
    if (!sizeLike || ACTION.test(t)) continue;
    let parent = b.parentElement;
    if (parent && parent.children.length === 1) parent = parent.parentElement; // a wrapper per option
    if (!parent) continue;
    byParent.set(parent, [...(byParent.get(parent) ?? []), b]);
  }
  for (const [parent, opts] of byParent) {
    if (opts.length < 2 || notPicker(classOf(parent))) continue;
    const named = opts.filter((o) => SIZE_WORD.test(clean(o.getAttribute("aria-label")))).length * 2 >= opts.length;
    // Bare numbers and letters only count inside the product's buy box (not review pages or carousels).
    if (!named && !(scope && scope.contains(parent)) && !nearAddButton(parent)) continue;
    const aria = clean(opts[0]!.getAttribute("aria-label"));
    // "Waist size 24" → "waist size"; else the words next to the group.
    const fromAria = aria.replace(/\s*[\d.,/]+[a-z]*\s*$/i, "").trim().toLowerCase();
    groups.push({
      label: named && fromAria && fromAria.length <= 20 && SIZE_WORD.test(fromAria) ? fromAria : labelNear(parent, ""),
      kind: "click",
      near: isNear(parent),
      container: parent,
      chosen: opts.some((o) => isChosen(o)),
      options: opts.map((o) => ({
        target: o,
        candidates: [o],
        input: null,
        value: null,
        text: clean(o.innerText) || clean(o.getAttribute("aria-label")),
        available: !flagsUnavailable(o) && !flagsUnavailable(o.parentElement),
      })),
    });
  }

  // 5. The rows of a size dropdown that is open: a custom list next to its "Select a size" button, or a
  // listbox. Rows can be any element (labels, list items, divs) with short words that read like sizes.
  if (arg.allowDialogs) {
    const trigger = document.querySelector("[data-sg-pick-trigger]");
    const boxes: Element[] = Array.from(document.querySelectorAll('[role="listbox"], [role="menu"]')).filter((l) => isShown(l));
    for (let a = trigger?.parentElement ?? null, i = 0; a && i < 5 && a !== document.body; a = a.parentElement, i++) boxes.push(a);
    const firstLine = (el: Element) => clean(((el as HTMLElement).innerText ?? "").split("\n")[0]);
    const readsLikeSize = (t: string) => SIZE_TOKEN.test(t) || SIZE_WORD.test(t) || t.split(/[\s/]+/).slice(0, 2).some((w) => SIZE_TOKEN.test(w));
    for (const box of boxes) {
      const rows = Array.from(box.querySelectorAll<HTMLElement>('[role="option"], [role="menuitem"], [role="menuitemradio"], li, label, button, a, div[tabindex], span[tabindex]')).filter((r) => {
        if (r === trigger || (trigger && (trigger.contains(r) || r.contains(trigger))) || covered.has(r) || !isShown(r)) return false;
        const t = firstLine(r);
        return t.length > 0 && t.length <= 24 && readsLikeSize(t) && !ACTION.test(t);
      });
      const outer = rows.filter((r) => !rows.some((o) => o !== r && o.contains(r)));
      if (outer.length < 2) continue;
      groups.push({
        label: "size",
        kind: "click",
        near: true,
        container: box,
        chosen: false,
        options: outer.map((o) => ({
          target: o,
          candidates: [o, ...Array.from(o.querySelectorAll<HTMLElement>("div, span"))].slice(0, 4),
          input: null,
          value: null,
          text: firstLine(o),
          available: !flagsUnavailable(o) && !OOS.test(clean(o.innerText)) && !o.querySelector('[disabled], [aria-disabled="true"]'),
        })),
      });
      break;
    }
  }

  for (const g of groups) {
    if (g.label === "option" && g.options.length > 0 && g.options.filter((o) => SIZE_WORD.test(o.text)).length * 2 >= g.options.length) g.label = "size";
  }
  const score = (g: Group) =>
    (/size/i.test(g.label) ? 6 : 0) + (g.label !== "option" ? 2 : 0) + (g.near ? 3 : 0) + (g.options.length >= 2 ? 2 : 0) + (g.options.some((o) => o.available) ? 1 : 0);
  groups.sort((a, b) => score(b) - score(a));
  // Detecting for a plan needs real evidence: a named group (size, colour…) or options that read like sizes.
  // "M", "32", "Size 9 US / 42 EU", "EU 42": options that read like sizes.
  const sizeish = (t: string) => SIZE_TOKEN.test(t) || SIZE_WORD.test(t) || t.split(/[\s/]+/).slice(0, 2).some((w) => SIZE_TOKEN.test(w));
  const credible = (g: Group) => g.label !== "option" || g.options.filter((o) => sizeish(o.text)).length * 2 >= g.options.length;
  // A one-size product still has to be chosen when the Add to cart button waits for it.
  const addWaits = Boolean(addBtn && (CHOOSE.test(fold(clean((addBtn as HTMLElement).innerText)).toLowerCase()) || (addBtn as HTMLButtonElement).disabled || addBtn.getAttribute("aria-disabled") === "true" || /(^|\s)([\w-]*[-_])?disabled(\s|$)/i.test(typeof (addBtn as HTMLElement).className === "string" ? (addBtn as HTMLElement).className : "")));
  const SIZE_LABEL = /size|taille|größe|grosse|talla|taglia|maat|rozmiar|storlek|størrelse|koko|tamanho|beden|pointure|misura/i;
  const usable = groups.filter((g) => credible(g) && g.options.length >= (mode === "detect" && !(addWaits && (g.near || SIZE_LABEL.test(g.label))) ? 2 : 1));
  const debug = arg.debug
    ? groups.map((g) => `${g.kind} "${g.label}" near=${g.near} n=${g.options.length} avail=${g.options.filter((o) => o.available).length} chosen=${g.chosen} credible=${credible(g)} texts=${g.options.slice(0, 6).map((o) => o.text.slice(0, 12)).join("|")}`)
    : undefined;
  const nearGroups = usable.filter((g) => g.near).length || usable.length;
  // A group picked earlier in this sequence counts as chosen even when the store shows no selected state.
  const best = mode === "mark-unselected" ? usable.find((g) => !g.chosen && !g.container?.closest("[data-sg-picked-group]")) : usable[0];

  document.querySelectorAll("[data-sg-pick], [data-sg-pick-input], [data-sg-pick-trigger]").forEach((e) => {
    e.removeAttribute("data-sg-pick");
    e.removeAttribute("data-sg-pick-input");
    e.removeAttribute("data-sg-pick-trigger");
  });
  if (mode === "mark") document.querySelectorAll("[data-sg-picked-group]").forEach((e) => e.removeAttribute("data-sg-picked-group"));
  if (!best) {
    // A "Select a size" button that opens the list of sizes (a custom dropdown or a size drawer).
    const trigger = Array.from(document.querySelectorAll<HTMLElement>('[aria-haspopup], [role="combobox"], button, [role="button"]')).find((b) => {
      if (!isShown(b) || excluded(b) || (b as HTMLButtonElement).disabled) return false;
      const t = fold(clean(b.innerText || b.getAttribute("aria-label"))).toLowerCase();
      const popup = b.getAttribute("aria-haspopup");
      return t.length <= 40 && (CHOOSE.test(t) || (Boolean(popup && popup !== "false") && SIZE_WORD.test(t)));
    });
    if (trigger && mode !== "mark-unselected") {
      if (marking) trigger.setAttribute("data-sg-pick-trigger", "1");
      return { found: true, label: "size", kind: "dropdown", value: null, available: 0, total: 0, input: false, groups: 1, debug };
    }
    return { found: false, label: "option", kind: null, value: null, available: 0, total: 0, input: false, groups: 0, debug };
  }
  const pick = best.options.filter((o) => o.available)[arg.skip ?? 0] ?? null;
  if (marking && pick) {
    best.container?.setAttribute("data-sg-picked-group", "1");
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
    groups: nearGroups,
    debug,
  };
}

export class OptionsSoldOutError extends Error {}

/** Detects the picker without touching the page. */
export async function detectOptionPicker(page: Page): Promise<OptionPickResult> {
  return page.evaluate(optionPickerInPage, { mode: "detect", choose: CHOOSE_OPTION_SOURCE, add: ADD_TO_CART_SOURCE } satisfies OptionPickerArgs);
}

/**
 * Selects the first in-stock option (size, colour, …) with real input events.
 * Throws OptionsSoldOutError when every option is sold out, and a plain Error when no picker is found.
 */
export async function selectFirstAvailableOption(page: Page, mode: "mark" | "mark-unselected" = "mark", skip = 0): Promise<OptionPickResult> {
  // A newsletter popup over the page would swallow the click.
  await dismissInterstitials(page);
  const args = { mode, choose: CHOOSE_OPTION_SOURCE, add: ADD_TO_CART_SOURCE, skip } satisfies OptionPickerArgs;
  let r = await page.evaluate(optionPickerInPage, args);
  if (r.found && r.kind === "dropdown") {
    // Open the dropdown, then pick from the list it shows (often drawn in a popover or drawer).
    await clickOption(page, page.locator('[data-sg-pick-trigger="1"]').first());
    await page.waitForTimeout(800);
    r = await page.evaluate(optionPickerInPage, { ...args, mode: "mark", allowDialogs: true } satisfies OptionPickerArgs);
    if (r.kind === "dropdown") r = { ...r, found: false };
  }
  if (!r.found) throw new Error("No size or option picker was found on the page.");
  if (r.available <= skip) throw new OptionsSoldOutError(`Every ${r.label} is sold out on this page.`);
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
