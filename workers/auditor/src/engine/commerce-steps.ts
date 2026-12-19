// Built-in checkout steps: accept the cookie banner, add the product to the cart, go to the cart and
// go to checkout. Each one finds its element afresh on every run, by platform conventions first and
// by the words stores use (in many languages) second, so it works across stores and survives redesigns.
// The in-page finders are self-contained: page.evaluate serialises them.

import type { Page } from "playwright";
import {
  ACCEPT_COOKIES_SOURCE,
  ADDED_TO_CART_SOURCE,
  ADD_TO_CART_SOURCE,
  BUILTIN_ACCEPT_COOKIES,
  BUILTIN_ADD_TO_CART,
  BUILTIN_CHECKOUT,
  BUILTIN_FIRST_AVAILABLE_OPTION,
  BUILTIN_OPEN_CART,
  BUY_NOW_SOURCE,
  CART_PATH,
  CART_WORD,
  CHOOSE_OPTION_SOURCE,
  CART_PATH_SOURCE,
  CART_WORD_SOURCE,
  CHECKOUT_SOURCE,
  EMPTY_CART_SOURCE,
  EXPRESS_PAY_SOURCE,
  GUEST_CHECKOUT_SOURCE,
  LOGIN_GATE_SOURCE,
  NOT_ADD_SOURCE,
  NOT_TERMS_SOURCE,
  PLACE_ORDER_SOURCE,
  SOLD_OUT_SOURCE,
  TERMS_SOURCE,
  type BuiltinSelector,
} from "@signalguard/core";
import { detectAndClickCmp } from "../cmp/registry.ts";
import { dismissInterstitials, isClickIntercepted } from "./interstitials.ts";
import { OptionsSoldOutError, detectOptionPicker, selectFirstAvailableOption, type OptionPickResult } from "./option-picker.ts";

/** A built-in step that could not be done, with a reason a store owner can act on. */
export class BuiltinStepError extends Error {}

const stepNotes = new WeakMap<Page, string[]>();
function addNote(page: Page, note: string): void {
  const list = stepNotes.get(page) ?? [];
  if (!list.includes(note)) list.push(note);
  stepNotes.set(page, list);
}
/** What the built-in steps had to do differently or where the journey had to stop, for the calibration report. */
export function takeStepNotes(page: Page): string[] {
  const list = stepNotes.get(page) ?? [];
  stepNotes.delete(page);
  return list;
}

const woken = new WeakMap<Page, string>();
/**
 * Many stores delay their scripts until a visitor moves the mouse or scrolls (speed apps do this),
 * and a click before then submits the bare HTML form. Move, scroll and let the scripts load, once per page.
 */
export async function wakePage(page: Page): Promise<void> {
  const url = page.url();
  if (woken.get(page) === url) return;
  woken.set(page, url);
  try {
    await page.mouse.move(320, 240);
    await page.mouse.move(640, 420, { steps: 4 });
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(250);
    await page.mouse.wheel(0, -240);
    await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
  } catch {
    // A page that is navigating away: nothing to wake.
  }
}

// ---------------------------------------------------------------------------------------------
// Add to cart
// ---------------------------------------------------------------------------------------------

export interface AddButtonInfo {
  found: boolean;
  label: string;
  disabled: boolean;
  soldOut: boolean;
  kind: "add" | "buy" | null;
  /** The button asks for a size or option first ("Select a size"); it turns into Add to cart after. */
  needsOption: boolean;
  /** Add buttons on the page: one on a product page, many on a category grid. */
  count: number;
}

export interface AddFinderArgs {
  add: string;
  notAdd: string;
  buyNow: string;
  soldOut: string;
  choose: string;
  mark: boolean;
}

export const ADD_FINDER_ARGS: Omit<AddFinderArgs, "mark"> = {
  add: ADD_TO_CART_SOURCE,
  notAdd: NOT_ADD_SOURCE,
  buyNow: BUY_NOW_SOURCE,
  soldOut: SOLD_OUT_SOURCE,
  choose: CHOOSE_OPTION_SOURCE,
};

/** Finds the product's main Add to cart button (not one in a recommendations grid or quick view). */
export function addToCartInPage(arg: AddFinderArgs): AddButtonInfo {
  const ADD = new RegExp(arg.add, "iu");
  const NOT = new RegExp(arg.notAdd, "iu");
  const BUY = new RegExp(arg.buyNow, "iu");
  const SOLD = new RegExp(arg.soldOut, "iu");
  const CHOOSE = new RegExp(arg.choose, "iu");
  const EXCLUDED = [
    "header", "footer", "nav", '[role="dialog"]', '[aria-modal="true"]', "dialog", '[class*="recommend" i]', '[class*="related" i]',
    '[class*="upsell" i]', '[class*="cross-sell" i]', '[class*="crosssell" i]', '[class*="recently" i]', '[class*="quick-view" i]',
    '[class*="quickview" i]', '[class*="quick-add" i]', '[class*="quickadd" i]', '[class*="quick-shop" i]', '[class*="quickshop" i]',
    '[class*="mini-cart" i]', '[class*="minicart" i]', '[class*="cart-drawer" i]', '[id*="cart-drawer" i]', '[id*="CartDrawer"]',
    "cart-drawer", '[class*="side-cart" i]', '[class*="sidecart" i]', '[class*="carousel" i]', '[class*="you-may" i]',
    '[class*="complete-the-look" i]', '[class*="shop-the-look" i]',
  ].join(", ");
  // Grid or list classes name recommendation grids, but also product pages laid out as a CSS grid
  // (Thomann): they exclude only when they hold several products.
  const GRIDLIKE = '[class*="product-grid" i], [class*="product-list" i]';
  const CARD = '[class*="product-card" i], [class*="product-tile" i], [class*="productcard" i], [class*="producttile" i], [class*="product-item" i]';
  const severalProducts = (a: Element) => {
    if (a.querySelectorAll(CARD).length >= 2) return true;
    let adds = 0;
    for (const b of Array.from(a.querySelectorAll('button, input[type="submit"], [role="button"]'))) {
      const r = (b as HTMLElement).getBoundingClientRect();
      if (r.width <= 4 || r.height <= 4) continue;
      const t = ((b as HTMLElement).innerText || (b as HTMLInputElement).value || b.getAttribute("aria-label") || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      if (ADD.test(t) && ++adds >= 2) return true;
    }
    return false;
  };
  // A button's own class only excludes it when it names a quick-view or quick-add button: stores hang
  // script hooks such as js-can-trigger-upsell on the main button (Glossier).
  const SELF_EXCLUDED =
    '[class*="quick-view" i], [class*="quickview" i], [class*="quick-add" i], [class*="quickadd" i], [class*="quick-shop" i], [class*="quickshop" i]';
  /** Inside an excluded area. The page root never counts: stores put words like "carousel" in <html> and <body> classes. */
  const excluded = (el: Element) => {
    if (el.matches(SELF_EXCLUDED)) return true;
    for (let a: Element | null = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      if (a.matches(EXCLUDED) || (a.matches(GRIDLIKE) && severalProducts(a))) return true;
    }
    return false;
  };
  const PLATFORM = [
    'form[action*="/cart/add"] [type="submit"]', 'form[action*="/cart/add"] button[name="add"]', "button.single_add_to_cart_button",
    "#product-addtocart-button", "#form-action-addToCart", "button.add-to-cart", ".add-to-cart-global", ".btn-buy",
    '[data-button-action="add-to-cart"]', "#button-cart", '[data-hook="add-to-cart"]', ".sqs-add-to-cart-button",
    ".product-form__submit", '[name="add-to-cart"]', '[data-testid*="add-to-cart" i]', '[data-testid*="addtocart" i]',
    '[data-testid*="add-to-bag" i]', '[data-test*="add-to-cart" i]', '[data-qa*="add-to-cart" i]', '[data-qa*="addtocart" i]',
    '[id*="add-to-cart" i]', '[id*="addtocart" i]', '[id*="add-to-bag" i]', '[class*="add-to-cart" i]', '[class*="addtocart" i]',
    '[class*="add-to-bag" i]', '[class*="addToCart"]', '[data-action*="add-to-cart" i]', '[data-action*="addtocart" i]',
  ].join(", ");
  const INTERACTIVE = 'button, input[type="submit"], input[type="button"], [role="button"], a';

  const shown = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const s = window.getComputedStyle(el as HTMLElement);
    return r.width > 4 && r.height > 4 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
  };
  const labelOf = (el: Element) =>
    (el instanceof HTMLInputElement ? el.value : (el as HTMLElement).innerText || el.textContent || "") ||
    el.getAttribute("aria-label") ||
    el.getAttribute("title") ||
    "";
  const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");
  const norm = (t: string) =>
    fold(t)
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .slice(0, 80);
  const h1 = document.querySelector("main h1") ?? document.querySelector("h1");
  const nearH1 = (el: Element) => {
    if (!h1) return false;
    let a: Element | null = el.parentElement;
    for (let i = 0; a && i < 9; i++, a = a.parentElement) {
      if (a === document.body || a === document.documentElement) return false;
      if (a.contains(h1)) return true;
    }
    return false;
  };
  const isDisabled = (el: Element) =>
    (el as HTMLButtonElement).disabled === true ||
    el.getAttribute("aria-disabled") === "true" ||
    el.getAttribute("data-disabled") === "true" ||
    /(^|\s)([\w-]*[-_])?disabled(\s|$)/i.test(typeof (el as HTMLElement).className === "string" ? (el as HTMLElement).className : "");

  // Buttons drawn as custom elements or divs with a "button" class (Angular and Vue themes): one
  // class token reads button or btn (not a part such as button__body), and no real button inside.
  const classButtons = Array.from(document.querySelectorAll('[class*="button" i], [class*="btn" i]')).filter((e) => {
    if (e.matches(INTERACTIVE) || e.closest(INTERACTIVE) || e.querySelector(INTERACTIVE)) return false;
    const cls = typeof (e as HTMLElement).className === "string" ? (e as HTMLElement).className : "";
    return cls.split(/\s+/).some((t) => /^(button|btn)(-[a-z0-9]+)*$/i.test(t));
  });
  const pool = new Set<Element>([
    ...Array.from(document.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"], a[href*="add-to-cart" i], a[href*="add_to_cart" i]')),
    ...Array.from(document.querySelectorAll(PLATFORM)).filter((e) => e.matches(INTERACTIVE)),
    ...classButtons,
  ]);
  type Best = { el: Element; label: string; soldOut: boolean; disabled: boolean; kind: "add" | "buy"; needsOption: boolean };
  let best: Best | null = null;
  let bestScore = -Infinity;
  let count = 0;
  for (const el of pool) {
    if (!shown(el) || excluded(el)) continue;
    const label = norm(labelOf(el));
    if (NOT.test(label)) continue;
    const platform = el.matches(PLATFORM);
    const isAdd = ADD.test(label);
    const isBuy = !isAdd && BUY.test(label);
    const soldOut = SOLD.test(label);
    // "Select a size": the product's add button until a size is chosen.
    const needsOption = !isAdd && !isBuy && CHOOSE.test(label);
    // A platform button may read "Sold out" or "Select a size" until a choice is made.
    if (!isAdd && !isBuy && !needsOption && !(platform && label.length <= 40)) continue;
    let score = isAdd ? 10 : isBuy ? 3 : needsOption ? 7 : 4;
    if (platform) score += 6;
    if (el.closest('form[action*="cart" i], form[data-product-form], form.cart, form#product_addtocart_form, product-form, [class*="product-form" i]')) score += 4;
    if (nearH1(el)) score += 3;
    if (el.closest('main, [role="main"], #main, #MainContent')) score += 1;
    if (window.getComputedStyle(el as HTMLElement).position === "fixed" || el.closest('[class*="sticky" i]')) score -= 3;
    if (isAdd) count++;
    if (score > bestScore) {
      bestScore = score;
      best = { el, label, soldOut, disabled: isDisabled(el) || needsOption, kind: isBuy ? "buy" : "add", needsOption };
    }
  }
  document.querySelectorAll("[data-sg-add]").forEach((e) => e.removeAttribute("data-sg-add"));
  if (!best) return { found: false, label: "", disabled: false, soldOut: false, kind: null, needsOption: false, count };
  if (arg.mark) {
    (best.el as HTMLElement).scrollIntoView({ block: "center", inline: "nearest" });
    best.el.setAttribute("data-sg-add", "1");
  }
  return { found: true, label: best.label, disabled: best.disabled, soldOut: best.soldOut, kind: best.kind, needsOption: best.needsOption, count };
}

export async function findAddToCart(page: Page, mark = false): Promise<AddButtonInfo> {
  return page.evaluate(addToCartInPage, { ...ADD_FINDER_ARGS, mark });
}

/** Requests that put something in a cart, on the platforms SignalGuard knows and on custom stores. */
const CART_REQUEST =
  /\/cart\/add|wc-ajax=add_to_cart|[?&]add-to-cart=|checkout\/cart\/add|remote\/v1\/cart\/add|cart\.php\?action=add|Cart-AddProduct|line-item\/add|controller=cart|route=checkout\/cart[./]add|\/carts?\/[^?]*(items|lines|entries)|\/api\/[^?]*cart|basket\/(add|items)|addtocart|add_to_cart|addToCart|add-to-cart|AddToBasket|addToBag|add-to-bag|\/bag\/(add|items)/i;
const CART_BODY = /cartLinesAdd|cartCreate|addToCart|AddToCart|addItemToCart|addLineItem|addProductsToCart|addToBag|add-to-cart=|add_to_cart/;
/** Tracking and monitoring hosts: their "add_to_cart" events are not the cart itself. */
const TRACKER_HOST =
  /google|doubleclick|facebook|fbcdn|tiktok|bing|pinterest|snap|klaviyo|criteo|hotjar|clarity|segment|amplitude|mixpanel|sentry|newrelic|nr-data|datadog|braze|attentive|yotpo|rakuten|awin|impact|partnerize|quantum|reddit|linkedin|twitter|outbrain|taboola|adroll|ometria|emarsys|bluecore|dynamic ?yield|optimizely|vwo/i;

function watchCartSignal(page: Page, ms: number): { done: Promise<boolean>; stop: () => void } {
  let resolve!: (v: boolean) => void;
  const done = new Promise<boolean>((r) => (resolve = r));
  const onRequest = (req: import("playwright").Request) => {
    let host = "";
    try {
      host = new URL(req.url()).hostname;
    } catch {
      return;
    }
    if (TRACKER_HOST.test(host)) return;
    if (CART_REQUEST.test(req.url())) return resolve(true);
    if (req.method() === "POST" && CART_BODY.test((req.postData() ?? "").slice(0, 4000))) resolve(true);
  };
  const onNav = (frame: import("playwright").Frame) => {
    if (frame === page.mainFrame() && CART_PATH.test(frame.url())) resolve(true);
  };
  page.on("request", onRequest);
  page.on("framenavigated", onNav);
  const timer = setTimeout(() => resolve(false), ms);
  return {
    done,
    stop: () => {
      clearTimeout(timer);
      page.off("request", onRequest);
      page.off("framenavigated", onNav);
    },
  };
}

async function addedMessageShown(page: Page): Promise<boolean> {
  return page
    .evaluate(
      (src: string) => new RegExp(src, "iu").test((document.body?.innerText ?? "").slice(0, 60_000).normalize("NFD").replace(/\p{M}/gu, "")),
      ADDED_TO_CART_SOURCE
    )
    .catch(() => false);
}

/** Clicks the element the in-page finder tagged, clearing popups in the way first. */
async function clickMarked(page: Page, selector: string): Promise<void> {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded({ timeout: 3_000 }).catch(() => {});
  await dismissInterstitials(page, loc);
  try {
    await loc.click({ timeout: 6_000 });
    return;
  } catch (err) {
    if (isClickIntercepted(err) && (await dismissInterstitials(page, loc))) {
      try {
        await loc.click({ timeout: 4_000 });
        return;
      } catch {
        // fall through
      }
    }
  }
  // Last resort: the element's own click handler, rather than whatever is drawn over that spot.
  await loc.evaluate((el) => (el as HTMLElement).click());
}

/** Add to cart is shown, enabled and asks for nothing more. */
async function addReady(page: Page): Promise<boolean> {
  const add = await findAddToCart(page).catch(() => null);
  return Boolean(add?.found && !add.disabled && !add.needsOption && !add.soldOut);
}

/**
 * Picks the first in-stock option of every option group the product needs (size, then length or
 * colour), until Add to cart is enabled. When the second group has nothing left for the first
 * pick (waist 26 comes in no length), it moves on to the next available first option.
 */
export async function chooseOptions(page: Page): Promise<OptionPickResult> {
  let soldOut: OptionsSoldOutError | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const first = await selectFirstAvailableOption(page, "mark", attempt);
    let combinationSoldOut = false;
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(500);
      if (await addReady(page)) return first;
      try {
        await selectFirstAvailableOption(page, "mark-unselected");
      } catch (err) {
        if (err instanceof OptionsSoldOutError) {
          soldOut = err;
          combinationSoldOut = true;
        }
        break; // nothing left to choose
      }
    }
    // Choosing the option that was already showing can leave the button disabled (no change event):
    // try the next available one.
    if (!combinationSoldOut && ((await addReady(page)) || first.available <= attempt + 1)) return first;
  }
  if (!soldOut) return selectFirstAvailableOption(page, "mark", 0);
  throw soldOut;
}

/** Picks the first in-stock size or option when the product has a picker. */
async function pickOptionIfAny(page: Page, includeSingle = false): Promise<boolean> {
  const picker = await detectOptionPicker(page).catch(() => null);
  if (!picker?.found) {
    // A one-option picker (a single colour) still has to be chosen on some themes.
    return includeSingle ? checkSingleOption(page) : false;
  }
  if (picker.kind !== "dropdown" && picker.available === 0) throw new OptionsSoldOutError(`Every ${picker.label} is sold out on this page.`);
  await chooseOptions(page);
  return true;
}

/** The store answered the add with an error page (e.g. Shopify's "Parameter Missing or Invalid"). */
class AddErrorPage extends Error {
  constructor(
    readonly status: number,
    readonly title: string
  ) {
    super(`HTTP ${status}${title ? `: "${title}"` : ""}`);
  }
}

/** Ticks the only option of a one-option radio group in the product form when none is chosen. */
async function checkSingleOption(page: Page): Promise<boolean> {
  return page
    .evaluate(() => {
      const form =
        document.querySelector<HTMLFormElement>('form[action*="/cart/add"]') ??
        document.querySelector<HTMLFormElement>("form.cart, form#product_addtocart_form, form[data-product-form]");
      if (!form) return false;
      const groups = new Map<string, HTMLInputElement[]>();
      for (const r of Array.from(form.querySelectorAll<HTMLInputElement>('input[type="radio"]'))) {
        groups.set(r.name, [...(groups.get(r.name) ?? []), r]);
      }
      let changed = false;
      for (const radios of groups.values()) {
        if (radios.some((r) => r.checked) || radios.length !== 1 || radios[0]!.disabled) continue;
        const label = radios[0]!.id ? document.querySelector<HTMLElement>(`label[for="${CSS.escape(radios[0]!.id)}"]`) : null;
        (label ?? radios[0]!).click();
        changed = true;
      }
      return changed;
    })
    .catch(() => false);
}

/** Items in a Shopify cart (null when the store isn't Shopify or the cart can't be read). */
async function shopifyCartCount(page: Page): Promise<number | null> {
  return page
    .evaluate(async () => {
      const w = window as unknown as { Shopify?: { routes?: { root?: string }; shop?: string } };
      if (!w.Shopify || !(w.Shopify.routes || w.Shopify.shop)) return null;
      try {
        const res = await fetch(`${w.Shopify.routes?.root || "/"}cart.js`, { credentials: "same-origin", headers: { accept: "application/json" } });
        if (!res.ok) return null;
        const cart = (await res.json()) as { item_count?: number };
        return typeof cart.item_count === "number" ? cart.item_count : null;
      } catch {
        return null;
      }
    })
    .catch(() => null);
}

/**
 * Clicks Add to cart and reports whether the product arrived. On Shopify the cart itself answers
 * (its item count); elsewhere a cart request, a move to the cart page or an "added" message does.
 */
async function clickAddAndConfirm(page: Page): Promise<boolean> {
  const countBefore = await shopifyCartCount(page);
  const signal = watchCartSignal(page, 8_000);
  let errorStatus = 0;
  const onResponse = (res: import("playwright").Response) => {
    if (res.request().isNavigationRequest() && res.frame() === page.mainFrame() && res.status() >= 400) errorStatus = res.status();
  };
  page.on("response", onResponse);
  try {
    await clickMarked(page, '[data-sg-add="1"]');
    const ok = await signal.done;
    await page.waitForLoadState("networkidle", { timeout: 4_000 }).catch(() => {});
    if (errorStatus) throw new AddErrorPage(errorStatus, (await page.title().catch(() => "")).slice(0, 80));
    if (countBefore !== null) {
      for (let i = 0; i < 6; i++) {
        const after = await shopifyCartCount(page);
        if (after !== null && after > countBefore) return true;
        await page.waitForTimeout(500);
      }
      return false;
    }
    return ok || (await addedMessageShown(page));
  } finally {
    signal.stop();
    page.off("response", onResponse);
  }
}

async function addToCartStep(page: Page): Promise<void> {
  await wakePage(page);
  await dismissInterstitials(page);
  let info = await findAddToCart(page, true);
  if (info.found && info.soldOut) throw new OptionsSoldOutError(`The product is sold out: its button reads "${info.label}".`);
  if (!info.found || info.disabled || info.needsOption) {
    // Usually a size or colour has to be chosen first: some stores hide or disable the button until then.
    const picked = await pickOptionIfAny(page);
    if (picked) await page.waitForTimeout(600);
    info = await findAddToCart(page, true);
    if (!info.found) {
      throw new BuiltinStepError("No Add to cart button was found on this page. Use an in-stock product page as the start URL.");
    }
    if (info.soldOut) throw new OptionsSoldOutError(`The product is sold out: its button reads "${info.label}".`);
    if (info.disabled || (info.needsOption && !picked)) {
      throw new BuiltinStepError(
        picked
          ? `The Add to cart button stayed disabled after a size or option was chosen (it reads "${info.label}").`
          : `The Add to cart button is disabled (it reads "${info.label}") and no size or option picker was found.`
      );
    }
  }
  try {
    if (await clickAddAndConfirm(page)) return;
  } catch (err) {
    if (!(err instanceof AddErrorPage)) throw err;
    // The bare form was submitted (scripts not ready, or no option chosen): go back and try once more.
    await page.goBack({ waitUntil: "domcontentloaded", timeout: 15_000 }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    await wakePage(page);
    await pickOptionIfAny(page, true).catch(() => false);
    const again = await findAddToCart(page, true);
    if (!again.found || again.disabled) throw new BuiltinStepError(`Adding to cart failed: the store answered with an error page (${err.message}).`);
    try {
      if (await clickAddAndConfirm(page)) return;
    } catch (err2) {
      if (err2 instanceof AddErrorPage) {
        throw new BuiltinStepError(`Adding to cart failed: the store answered with an error page (${err2.message}). A size or option may need choosing first.`);
      }
      throw err2;
    }
    return;
  }
  // No sign the product reached the cart: many stores ask for a size only after the click.
  if (await pickOptionIfAny(page).catch(() => false)) {
    const again = await findAddToCart(page, true);
    if (again.found && !again.disabled && (await clickAddAndConfirm(page))) return;
  }
  // Shopify's cart says for certain that nothing arrived.
  if ((await shopifyCartCount(page)) === 0) {
    throw new BuiltinStepError("Add to cart was clicked, but the product didn't reach the cart (it is still empty).");
  }
  // Not confirmed, but not proven to have failed either: the cart step shows whether it worked.
}

// ---------------------------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------------------------

export interface CartTarget {
  url: string | null;
  via: "platform" | "link" | null;
  /** A cart icon button was tagged with data-sg-cart for a click (no cart URL on the page). */
  iconMarked: boolean;
}

/** The store's cart page URL from platform settings or the header's cart link; else tags the cart icon. */
export function cartTargetInPage(arg: { cartPath: string; cartWord: string }): CartTarget {
  const w = window as unknown as Record<string, any>;
  const abs = (u: string | null | undefined) => {
    if (!u) return null;
    try {
      return new URL(u, location.href).toString();
    } catch {
      return null;
    }
  };
  const routes = w.Shopify?.routes;
  if (w.Shopify && (routes || w.Shopify.shop)) return { url: abs(`${routes?.root || "/"}cart`), via: "platform", iconMarked: false };
  if (w.wc_add_to_cart_params?.cart_url) return { url: abs(w.wc_add_to_cart_params.cart_url), via: "platform", iconMarked: false };
  if (w.checkout?.shoppingCartUrl) return { url: abs(w.checkout.shoppingCartUrl), via: "platform", iconMarked: false };
  const psCart = w.prestashop?.urls?.pages?.cart;
  if (typeof psCart === "string") return { url: abs(`${psCart}${psCart.includes("?") ? "&" : "?"}action=show`), via: "platform", iconMarked: false };
  if (typeof w.router?.["frontend.checkout.cart.page"] === "string") return { url: abs(w.router["frontend.checkout.cart.page"]), via: "platform", iconMarked: false };
  if (w.BCData) return { url: abs("/cart.php"), via: "platform", iconMarked: false };

  const CP = new RegExp(arg.cartPath, "i");
  const CW = new RegExp(`(^|[^\\p{L}])(${arg.cartWord})([^\\p{L}]|$)`, "iu");
  const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");
  const site = location.hostname.split(".").slice(-2).join(".");
  const labelOf = (el: Element) =>
    fold(`${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("title") ?? ""} ${(el as HTMLElement).innerText ?? ""} ${el.getAttribute("data-testid") ?? ""} ${el.id} ${typeof (el as HTMLElement).className === "string" ? (el as HTMLElement).className : ""}`)
      .replace(/\s+/g, " ")
      .trim();
  let bestUrl: string | null = null;
  let bestScore = 0;
  for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
    const raw = a.getAttribute("href") ?? "";
    if (!raw || raw.startsWith("#") || /^(javascript|mailto|tel):/i.test(raw)) continue;
    let u: URL;
    try {
      u = new URL(a.href);
    } catch {
      continue;
    }
    if (!u.hostname.endsWith(site) || !/^https?:$/.test(u.protocol)) continue;
    const path = `${u.pathname}${u.search}`;
    let score = 0;
    if (CP.test(path)) score += 5;
    if (CW.test(labelOf(a))) score += 2;
    if (a.closest('header, nav, [class*="header" i]')) score += 2;
    if (/wish|favou?rite|account|login|sign-?in/i.test(path)) score -= 6;
    if (/checkout/i.test(u.pathname) && !CP.test(path)) score -= 4;
    if (score > bestScore) {
      bestScore = score;
      bestUrl = u.toString();
    }
  }
  if (bestUrl && bestScore >= 5) return { url: bestUrl, via: "link", iconMarked: false };

  // No cart URL: tag the header's cart button (it opens a drawer).
  document.querySelectorAll("[data-sg-cart]").forEach((e) => e.removeAttribute("data-sg-cart"));
  // The page's top bar: a header-like element (or one itself, such as NA-KD's sg-header-cart-button
  // link outside any <header>), or the top 200px of the document.
  const TOP_BAR = 'header, nav, [role="banner"], [class*="header" i], [id*="header" i], [class*="topbar" i], [class*="navbar" i]';
  const NOT_ICON = /wish|favou?rite|account|login|\badd\b|hinzufugen|ajouter|anadir|aggiungi|toevoegen|lagg i|laeg i|legg i|dodaj/i;
  const icon = Array.from(document.querySelectorAll('a, button, [role="button"]'))
    .filter((el) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      if (r.width <= 4 || r.height <= 4 || window.getComputedStyle(el).visibility === "hidden") return false;
      return Boolean(el.closest(TOP_BAR)) || r.top + window.scrollY < 200;
    })
    .find((el) => CW.test(labelOf(el)) && !NOT_ICON.test(labelOf(el)));
  if (icon) {
    icon.setAttribute("data-sg-cart", "1");
    return { url: null, via: null, iconMarked: true };
  }
  return { url: null, via: null, iconMarked: false };
}

/** Tags the header's cart button or link (the one that opens a cart drawer) with data-sg-cart. */
export function cartIconInPage(cartWord: string): boolean {
  const CW = new RegExp(`(^|[^\\p{L}])(${cartWord})([^\\p{L}]|$)`, "iu");
  const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");
  const labelOf = (el: Element) =>
    fold(`${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("title") ?? ""} ${(el as HTMLElement).innerText ?? ""} ${el.getAttribute("data-testid") ?? ""} ${el.id} ${typeof (el as HTMLElement).className === "string" ? (el as HTMLElement).className : ""} ${el.getAttribute("href") ?? ""}`)
      .replace(/\s+/g, " ")
      .trim();
  document.querySelectorAll("[data-sg-cart]").forEach((e) => e.removeAttribute("data-sg-cart"));
  // The page's top bar: a header-like element (or one itself), or the top 200px of the document.
  const TOP_BAR = 'header, nav, [role="banner"], [class*="header" i], [id*="header" i], [class*="topbar" i], [class*="navbar" i]';
  const NOT_ICON = /wish|favou?rite|account|login|\badd\b|hinzufugen|ajouter|anadir|aggiungi|toevoegen|lagg i|laeg i|legg i|dodaj/i;
  const icon = Array.from(document.querySelectorAll('a, button, [role="button"]'))
    .filter((el) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      if (r.width <= 4 || r.height <= 4 || window.getComputedStyle(el).visibility === "hidden") return false;
      return Boolean(el.closest(TOP_BAR)) || r.top + window.scrollY < 200;
    })
    .find((el) => CW.test(labelOf(el)) && !NOT_ICON.test(labelOf(el)));
  if (!icon) return false;
  icon.setAttribute("data-sg-cart", "1");
  return true;
}

const checkoutVisible = (page: Page) =>
  page.evaluate(checkoutInPage, { ...CHECKOUT_FINDER_ARGS, mark: false }).then((i) => i.found || i.hiddenNative, () => false);

/**
 * Opens a cart drawer from the header, for stores without a cart page. The cart button usually
 * toggles the drawer, so it is only clicked while no checkout button shows, and checked afterwards.
 */
async function openCartDrawer(page: Page): Promise<boolean> {
  // A drawer may be opening on its own (a "?openCartDrawer" link, an add-to-cart animation): give it a
  // moment, since clicking the cart button while it opens would close it again.
  for (let i = 0; i < 4; i++) {
    if (await checkoutVisible(page)) return true;
    await page.waitForTimeout(500);
  }
  if (!(await page.evaluate(cartIconInPage, CART_WORD_SOURCE).catch(() => false))) return false;
  await clickMarked(page, '[data-sg-cart="1"]').catch(() => {});
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(500);
    if (await checkoutVisible(page)) return true;
  }
  return false;
}

async function openCartStep(page: Page): Promise<void> {
  await wakePage(page);
  // Adding to cart often opens a cart drawer with its checkout button: that is the cart, so stay.
  if (await checkoutVisible(page)) return;
  await dismissInterstitials(page);
  const target = await page.evaluate(cartTargetInPage, { cartPath: CART_PATH_SOURCE, cartWord: CART_WORD_SOURCE });
  if (target.url) {
    if (CART_PATH.test(page.url()) && page.url().split("#")[0] === target.url.split("#")[0]) return;
    await page.goto(target.url, { waitUntil: "domcontentloaded", timeout: 15_000 });
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    // A store with only a cart drawer sends /cart elsewhere (e.g. "/?openCartDrawer=true"): open the drawer.
    if (!CART_PATH.test(new URL(page.url()).pathname)) {
      await wakePage(page);
      await openCartDrawer(page);
    }
    return;
  }
  if (target.iconMarked) {
    await clickMarked(page, '[data-sg-cart="1"]');
    await page.waitForTimeout(1_500);
    return;
  }
  throw new BuiltinStepError("No cart link or cart page was found on this page.");
}

// ---------------------------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------------------------

export interface CheckoutButtonInfo {
  found: boolean;
  label: string;
  disabled: boolean;
  /** An unticked terms checkbox next to the button, tagged data-sg-terms. */
  termsMarked: boolean;
  emptyCart: boolean;
  /** A checkout button exists but is hidden (a closed cart drawer). */
  hidden: boolean;
  /**
   * The store's own checkout button is hidden inside an open cart, under an app's replacement button
   * (returns or shipping-protection apps draw theirs in a closed shadow root). Tagged data-sg-checkout-hidden.
   */
  hiddenNative: boolean;
}

export function checkoutInPage(arg: {
  checkout: string;
  express: string;
  placeOrder: string;
  emptyCart: string;
  terms: string;
  notTerms: string;
  mark: boolean;
}): CheckoutButtonInfo {
  const CHECK = new RegExp(arg.checkout, "iu");
  const EXP = new RegExp(arg.express, "iu");
  const PLACE = new RegExp(arg.placeOrder, "iu");
  const EMPTY = new RegExp(arg.emptyCart, "iu");
  const TERMS = new RegExp(arg.terms, "iu");
  const NOT_TERMS = new RegExp(arg.notTerms, "iu");
  const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");
  const CONTINUE_SHOPPING = new RegExp(fold('continue shopping|keep shopping|weiter einkaufen|continuer (mes |vos )?achats|seguir comprando|continua (lo )?shopping|verder winkelen|kontynuuj zakupy|fortsätt handla|fortsæt med at handle|jatka ostoksia'), "i");
  // Platform conventions for the checkout button. The broad ones (any id or class with "checkout")
  // also match links near it ("Been referred by a friend?"), so they only count for a short label.
  const STRONG = [
    'button[name="checkout"]', 'input[name="checkout"]', "#checkout", 'a[href$="/checkout"]', 'a[href*="/checkout?"]',
    'a[href*="/checkout/"]:not([href*="/checkout/cart"])', ".checkout-button", '[data-role="proceed-to-checkout"]', ".action.primary.checkout",
    ".checkout-btn", ".begin-checkout-btn", 'a[href*="route=checkout/checkout"]', 'a[href*="controller=order"]',
  ].join(", ");
  const WEAK = ['[data-testid*="checkout" i]', '[data-test*="checkout" i]', '[data-qa*="checkout" i]', '[id*="checkout" i]', '[class*="checkout" i]'].join(", ");
  const PLATFORM = `${STRONG}, ${WEAK}`;
  // Some stores draw Checkout as a span or div (role="link", tabindex or an onclick handler).
  const INTERACTIVE = 'button, a[href], input[type="submit"], input[type="button"], [role="button"], [role="link"], span[tabindex], div[tabindex], span[onclick], div[onclick]';
  // Express payment buttons (PayPal, Apple Pay…) open a payment sheet, not the store's checkout. The
  // platform containers are certain; class hints are not (a wrapper named "checkout-express-buttons"
  // also holds the real Checkout button), so they only rule out buttons whose text isn't Checkout.
  const EXPRESS_BOX = ".additional-checkout-buttons, .dynamic-checkout__content, shopify-payment-button";
  const EXPRESS_HINT = '[class*="express" i], [class*="paypal" i], [id*="paypal" i], [class*="apple-pay" i], [class*="applepay" i], [class*="google-pay" i], [class*="gpay" i], [class*="amazon" i], [class*="klarna" i]';
  const baseDomain = (host: string) => host.split(".").slice(-2).join(".");
  /** A link to another site (a referral or review widget) is never the store's checkout. */
  const offSite = (el: Element) => {
    const href = el.getAttribute("href");
    if (!href || !(el instanceof HTMLAnchorElement)) return false;
    try {
      const host = new URL(href, location.href).hostname;
      return baseDomain(host) !== baseDomain(location.hostname) && !/shopify|myshopify|shop\.app/i.test(host);
    } catch {
      return false;
    }
  };
  const CART_BOX = '[role="dialog"], [aria-modal="true"], dialog, cart-drawer, [class*="drawer" i], [class*="cart" i], [id*="cart" i], [class*="basket" i], [id*="basket" i], [class*="bag" i], [class*="checkout" i]';
  /** The site footer's links, but not a cart drawer's own footer (where its Checkout button often sits). */
  const inSiteFooter = (el: Element) => {
    const f = el.closest('footer, [role="contentinfo"]');
    return Boolean(f && !f.closest(CART_BOX));
  };

  const shown = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const s = window.getComputedStyle(el as HTMLElement);
    return r.width > 4 && r.height > 4 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
  };
  const inView = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
  };
  /** The element's surroundings are on screen: an open cart, not a closed drawer. */
  const containerOpen = (el: Element) => {
    let p = el.parentElement;
    for (let i = 0; p && i < 3; i++, p = p.parentElement) if (shown(p) && inView(p)) return true;
    return false;
  };
  const labelOf = (el: Element) =>
    fold((el instanceof HTMLInputElement ? el.value : (el as HTMLElement).innerText || el.textContent || "") || el.getAttribute("aria-label") || el.getAttribute("title") || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .slice(0, 80);
  const isDisabled = (el: Element) =>
    (el as HTMLButtonElement).disabled === true ||
    el.getAttribute("aria-disabled") === "true" ||
    el.getAttribute("data-disabled") === "true" ||
    /(^|\s)([\w-]*[-_])?disabled(\s|$)/i.test(typeof (el as HTMLElement).className === "string" ? (el as HTMLElement).className : "");

  const pool = new Set<Element>([
    ...Array.from(document.querySelectorAll(INTERACTIVE)),
    ...Array.from(document.querySelectorAll(PLATFORM)).filter((e) => e.matches(INTERACTIVE)),
  ]);
  let best: Element | null = null;
  let bestLabel = "";
  let bestScore = -Infinity;
  let hidden = false;
  let hiddenNative: Element | null = null;
  for (const el of pool) {
    if (el.closest(EXPRESS_BOX) || inSiteFooter(el) || offSite(el)) continue;
    if (!shown(el)) {
      if (CHECK.test(labelOf(el)) || CHECK.test(fold(el.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase())) {
        hidden = true;
        if (!hiddenNative && el.matches(PLATFORM) && containerOpen(el)) hiddenNative = el;
      }
      continue;
    }
    const label = labelOf(el);
    if (EXP.test(label) || PLACE.test(label) || CONTINUE_SHOPPING.test(label)) continue;
    const byText = CHECK.test(label);
    if (!byText && el.closest(EXPRESS_HINT)) continue;
    const strong = el.matches(STRONG);
    // Matched by markup alone: a short label, never a question ("Been referred by a friend?").
    const byPlatform =
      label.length > 0 &&
      !label.includes("?") &&
      ((strong && label.length <= 50) || (!strong && el.matches(WEAK) && label.length <= 24 && label.split(" ").length <= 3));
    if (!byText && !byPlatform) continue;
    let score = byText ? 10 : 4;
    if (byPlatform) score += strong ? 5 : 2;
    if (el.closest('form[action*="cart" i], [class*="cart" i], [id*="cart" i], [class*="basket" i], [id*="basket" i], [class*="bag" i], cart-drawer, main')) score += 3;
    if (el.closest("header, nav")) score -= 4;
    if (/primary|btn--primary|button--primary|cta/i.test(typeof (el as HTMLElement).className === "string" ? (el as HTMLElement).className : "")) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = el;
      bestLabel = label;
    }
  }
  document.querySelectorAll("[data-sg-checkout], [data-sg-terms], [data-sg-checkout-hidden]").forEach((e) => {
    e.removeAttribute("data-sg-checkout");
    e.removeAttribute("data-sg-terms");
    e.removeAttribute("data-sg-checkout-hidden");
  });
  if (!best) {
    const emptyCart = EMPTY.test(fold((document.body?.innerText ?? "").slice(0, 40_000)).toLowerCase());
    if (hiddenNative && arg.mark) hiddenNative.setAttribute("data-sg-checkout-hidden", "1");
    const nativeLabel = hiddenNative ? fold(hiddenNative.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 80) : "";
    return { found: false, label: nativeLabel, disabled: false, termsMarked: false, emptyCart, hidden, hiddenNative: Boolean(hiddenNative) && !emptyCart };
  }
  // An unticked terms checkbox near the button (some carts require it before checkout).
  let termsMarked = false;
  let scope: Element | null = best.parentElement;
  for (let i = 0; scope && i < 6 && !termsMarked; i++, scope = scope.parentElement) {
    for (const box of Array.from(scope.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))) {
      if (box.checked) continue;
      const label = fold(`${box.id ? document.querySelector(`label[for="${CSS.escape(box.id)}"]`)?.textContent ?? "" : ""} ${box.closest("label")?.textContent ?? ""} ${box.name} ${box.id}`);
      if (TERMS.test(label) && !NOT_TERMS.test(label)) {
        const target = (box.id && document.querySelector(`label[for="${CSS.escape(box.id)}"]`)) || box.closest("label") || box;
        if (arg.mark) target.setAttribute("data-sg-terms", "1");
        termsMarked = true;
        break;
      }
    }
  }
  if (arg.mark) {
    (best as HTMLElement).scrollIntoView({ block: "center", inline: "nearest" });
    best.setAttribute("data-sg-checkout", "1");
  }
  const disabled = isDisabled(best);
  // A disabled checkout button on an empty cart: say the cart is empty, which is the real problem.
  const emptyCart = disabled && EMPTY.test(fold((document.body?.innerText ?? "").slice(0, 40_000)).toLowerCase());
  return { found: true, label: bestLabel, disabled, termsMarked, emptyCart, hidden: false, hiddenNative: false };
}

export const CHECKOUT_FINDER_ARGS = {
  checkout: CHECKOUT_SOURCE,
  express: EXPRESS_PAY_SOURCE,
  placeOrder: PLACE_ORDER_SOURCE,
  emptyCart: EMPTY_CART_SOURCE,
  terms: TERMS_SOURCE,
  notTerms: NOT_TERMS_SOURCE,
};

/** The first checkout page: a checkout URL that is not the cart, on most platforms and languages. */
const CHECKOUT_PAGE =
  /\/checkouts?(\/|$|\?)|\/checkout\/(?!cart)|\/kasse|[/-](til|till|zur|naar)-kass(en|an|a|e)\b|\/commande|\/tunnel|\/pedido|\/cassa|afrekenen|zamowienie|\/kassa|\/onepage|COCustomer|COShipping|CheckoutShippingServices|Checkout-Login|Checkout-Begin|controller=order\b|route=checkout\/checkout|\/order\/(?!history)/i;

export function isCheckoutPageUrl(url: string): boolean {
  return CHECKOUT_PAGE.test(url) && !CART_PATH.test(url.replace(/\/checkout\/(?=cart)/i, "/x/"));
}

function guestInPage(src: string): boolean {
  const GUEST = new RegExp(src, "iu");
  document.querySelectorAll("[data-sg-guest]").forEach((e) => e.removeAttribute("data-sg-guest"));
  const el = Array.from(document.querySelectorAll('button, a[href], [role="button"], input[type="submit"], label')).find((b) => {
    const r = (b as HTMLElement).getBoundingClientRect();
    const t = ((b as HTMLElement).innerText || (b as HTMLInputElement).value || "").normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();
    return r.width > 4 && r.height > 4 && t.length <= 60 && GUEST.test(t);
  });
  if (!el) return false;
  el.setAttribute("data-sg-guest", "1");
  return true;
}

const POSTAL_ARGS = {
  field: "zip|postal|postcode|post_code|post-code|plz|postleitzahl|code ?postal|codigo ?postal|código ?postal|cod(ice)? ?postale|\\bcap\\b|\\bcp\\b|postnummer|postinumero|kod ?pocztowy",
};

/**
 * Runs inside the page: tags an empty, visible ZIP / postal code field on the cart page with
 * data-sg-postal, and its nearby Confirm / Apply button with data-sg-postal-submit. Returns the
 * sample code to type for the store's country (from the URL locale or the page language).
 */
export function postalCodeInPage(arg: { field: string }): string | null {
  const FIELD = new RegExp(arg.field, "i");
  document.querySelectorAll("[data-sg-postal], [data-sg-postal-submit]").forEach((e) => {
    e.removeAttribute("data-sg-postal");
    e.removeAttribute("data-sg-postal-submit");
  });
  const shown = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const st = window.getComputedStyle(el as HTMLElement);
    return r.width > 4 && r.height > 4 && st.visibility !== "hidden" && st.display !== "none";
  };
  const input = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="text"], input[type="tel"], input[type="number"], input:not([type])')).find((i) => {
    if (!shown(i) || i.value.trim() || i.closest("header, footer, nav, form[action*='search' i], [role='search']")) return false;
    const label = i.id ? document.querySelector(`label[for="${CSS.escape(i.id)}"]`)?.textContent ?? "" : "";
    return FIELD.test(`${i.name} ${i.id} ${i.placeholder} ${i.getAttribute("aria-label") ?? ""} ${i.getAttribute("autocomplete") ?? ""} ${label}`);
  });
  if (!input) return null;
  input.setAttribute("data-sg-postal", "1");
  // The button next to the field (Confirm, Apply, Calculate…), if any.
  let box: Element | null = input.parentElement;
  for (let i = 0; box && i < 4; i++, box = box.parentElement) {
    const btn = Array.from(box.querySelectorAll('button, input[type="submit"], [role="button"]')).find((b) => shown(b) && !(b as HTMLButtonElement).disabled);
    if (btn) {
      btn.setAttribute("data-sg-postal-submit", "1");
      break;
    }
  }
  // A real code for the store's country, so the store accepts it (no personal data).
  const SAMPLE: Record<string, string> = {
    us: "10001", ca: "M5V 3L9", gb: "SW1A 1AA", uk: "SW1A 1AA", ie: "D02 X285", de: "10115", at: "1010", ch: "8001", fr: "75001",
    be: "1000", nl: "1012 JS", lu: "1009", es: "28001", pt: "1100-148", it: "00118", dk: "1050", se: "111 22", no: "0150", fi: "00100",
    pl: "00-001", cz: "110 00", au: "2000", nz: "1010", jp: "100-0001", in: "110001", pk: "54000", sg: "018956", br: "01310-000", mx: "06000",
  };
  const fromPath = location.pathname.match(/^\/(?:[a-z]{2}[-_])?([a-z]{2})(?:[-_][a-z]{2})?(?:\/|$)/i)?.[1]?.toLowerCase();
  const fromLocale = location.pathname.match(/^\/[a-z]{2}[-_]([a-z]{2})(?:\/|$)/i)?.[1]?.toLowerCase();
  const fromLang = document.documentElement.lang.split(/[-_]/)[1]?.toLowerCase();
  const fromTld = location.hostname.split(".").pop()?.toLowerCase();
  const country = [fromLocale, fromLang, fromTld, fromPath].find((c) => c && SAMPLE[c]);
  return SAMPLE[country ?? "us"] ?? "10001";
}

/** Runs inside the page: a notice or error on screen that asks for a ZIP or postal code. */
export function postalPromptInPage(arg: { field: string }): boolean {
  const FIELD = new RegExp(arg.field, "i");
  return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open], [role="alert"], [aria-live]')).some((d) => {
    const r = d.getBoundingClientRect();
    const t = (d as HTMLElement).innerText ?? "";
    return r.width > 0 && r.height > 0 && t.length < 400 && FIELD.test(t);
  });
}

/**
 * After a checkout click: waits up to 20s for the checkout page, returning early when the store
 * asks something first (a sign-in panel with a guest option, a ZIP code prompt).
 */
async function awaitCheckout(page: Page, before: string, watch: { guest: boolean; postal: boolean }): Promise<"left" | "guest" | "postal" | "login" | "none"> {
  const until = Date.now() + 20_000;
  let polls = 0;
  while (Date.now() < until) {
    if (page.url() !== before) return "left";
    await page.waitForTimeout(500);
    if (page.url() !== before) return "left";
    if (++polls % 2 !== 0) continue; // look for prompts once a second
    if (watch.guest && (await page.evaluate(guestInPage, GUEST_CHECKOUT_SOURCE).catch(() => false))) return "guest";
    if (watch.postal && (await page.evaluate(postalPromptInPage, POSTAL_ARGS).catch(() => false))) return "postal";
    // A sign-in window with no guest option (checked after the guest option, which wins): no need to wait it out.
    if (watch.guest && polls >= 4 && (await page.evaluate(loginGateInPage, LOGIN_GATE_SOURCE).catch(() => false))) return "login";
  }
  return page.url() !== before ? "left" : "none";
}

async function fillPostalCode(page: Page): Promise<void> {
  const code = await page.evaluate(postalCodeInPage, POSTAL_ARGS).catch(() => null);
  if (!code) return;
  await dismissInterstitials(page);
  const field = page.locator('[data-sg-postal="1"]').first();
  await field.fill(code, { timeout: 4_000 }).catch(() => {});
  const submit = page.locator('[data-sg-postal-submit="1"]').first();
  if (await submit.count().catch(() => 0)) await submit.click({ timeout: 4_000 }).catch(() => {});
  else await field.press("Enter").catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  await page.waitForTimeout(800);
}

/** Runs inside the page: a sign-in or registration window (or page) that asks for an account, with no guest option. */
export function loginGateInPage(src: string): boolean {
  const LOGIN = new RegExp(src, "iu");
  const shown = (el: Element) => {
    const r = el.getBoundingClientRect();
    const st = window.getComputedStyle(el);
    return r.width > 40 && r.height > 40 && st.visibility !== "hidden" && st.display !== "none";
  };
  const scopes: Element[] = Array.from(
    document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open], [class*="modal" i], [class*="popup" i]')
  ).filter(shown);
  if (/log-?in|sign-?in|account|anmelden|connexion|identif|regist/i.test(location.pathname)) scopes.push(document.body);
  const isAccountField = (i: HTMLInputElement) => {
    const r = i.getBoundingClientRect();
    if (r.width < 20 || r.height < 10 || window.getComputedStyle(i).visibility === "hidden") return false;
    if (i.type === "email" || i.type === "password") return true;
    return /mail|user|login|account|konto|compte|cuenta/i.test(`${i.name} ${i.id} ${i.placeholder} ${i.getAttribute("aria-label") ?? ""} ${i.autocomplete}`);
  };
  return scopes.some((box) => {
    const fields = Array.from(box.querySelectorAll<HTMLInputElement>('input[type="email"], input[type="password"], input[type="text"], input:not([type])'));
    const text = ((box as HTMLElement).innerText ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().slice(0, 3_000);
    return fields.some(isAccountField) && LOGIN.test(text);
  });
}

/** The page is a cart page: by its URL, or by a page title that starts with a cart word ("Winkelwagen | Coolblue"). */
async function onCartPage(page: Page): Promise<boolean> {
  const url = page.url();
  if (isCheckoutPageUrl(url)) return false;
  if (CART_PATH.test(url)) return true;
  const title = (await page.title().catch(() => "")).split(/\s[|\-–—·:]\s/)[0]?.trim() ?? "";
  return title.length > 0 && title.length <= 30 && CART_WORD.test(title);
}

const SIGN_IN_NOTE =
  "Checkout on this store starts with a sign-in or registration step and offers no guest checkout, so the journey ends there, after the checkout click. Journeys never sign in.";
const HIDDEN_NATIVE_NOTE =
  "An app's button (shipping protection or free returns) covers the store's own checkout button, so SignalGuard clicks the store's button directly.";

/** One checkout click: finds the checkout button on the current page, clicks it and waits for the next page. */
async function checkoutOnce(page: Page): Promise<void> {
  await wakePage(page);
  await dismissInterstitials(page);
  // Some carts send the shopper straight on to checkout.
  if (isCheckoutPageUrl(page.url())) return;
  const find = () => page.evaluate(checkoutInPage, { ...CHECKOUT_FINDER_ARGS, mark: true });
  let info = await find();
  // A cart drawer that opened on its own (or a slow cart page) may still be rendering the button.
  for (let i = 0; i < 2 && !info.found && !info.hiddenNative; i++) {
    await page.waitForTimeout(1_500);
    info = await find();
  }
  if (!info.found && !info.hiddenNative && (info.hidden || !(await onCartPage(page))) && (await openCartDrawer(page))) {
    // The button is in a closed cart drawer (or one that only renders while open): open it from the header.
    info = await find();
    if (!info.found && !info.hiddenNative) {
      await page.waitForTimeout(2_000);
      info = await find();
    }
  }
  if (!info.found && !info.hiddenNative) {
    throw new BuiltinStepError(
      info.emptyCart
        ? "The cart is empty, so there is no checkout button: the product didn't reach the cart in the earlier steps."
        : "No checkout button was found on the cart page."
    );
  }
  if (info.found && info.termsMarked) {
    await clickMarked(page, '[data-sg-terms="1"]').catch(() => {});
    info = await find();
  }
  if (info.found && info.disabled && info.emptyCart) {
    throw new BuiltinStepError("The cart is empty, so checkout is disabled: the product didn't reach the cart in the earlier steps.");
  }
  if (info.found && info.disabled) {
    throw new BuiltinStepError(`The checkout button${info.label ? ` ("${info.label}")` : ""} is disabled.`);
  }
  if (!info.found && !info.hiddenNative) throw new BuiltinStepError("No checkout button was found on the cart page.");
  const before = page.url();
  // The store's own button, or (when an app hides it under its own button) a direct click on the hidden one.
  const press = async (which: CheckoutButtonInfo): Promise<void> => {
    if (which.found) await clickMarked(page, '[data-sg-checkout="1"]');
    else await page.evaluate(() => (document.querySelector('[data-sg-checkout-hidden="1"]') as HTMLElement | null)?.click());
  };
  const asGuest = async (): Promise<boolean> => {
    await clickMarked(page, '[data-sg-guest="1"]').catch(() => {});
    return (await awaitCheckout(page, before, { guest: false, postal: false })) === "left" || isCheckoutPageUrl(page.url());
  };
  if (!info.found) addNote(page, HIDDEN_NATIVE_NOTE);
  await press(info);
  let outcome = await awaitCheckout(page, before, { guest: true, postal: true });
  // A sign-in panel opened over the cart: continue as a guest.
  if (outcome === "guest") outcome = (await asGuest()) ? "left" : "none";
  if (outcome !== "left") {
    // A sign-in window with no guest option: as far as a journey can go.
    if (outcome === "login" || (await page.evaluate(loginGateInPage, LOGIN_GATE_SOURCE).catch(() => false))) {
      addNote(page, SIGN_IN_NOTE);
      return;
    }
    // Some carts ask for a ZIP or postal code (sales tax, delivery) before checkout opens.
    if (outcome === "postal" || (await page.evaluate(postalCodeInPage, POSTAL_ARGS).catch(() => null))) {
      await fillPostalCode(page);
    }
    // A popup (an upsell, a notice) may have swallowed the click: clear it and click once more.
    await dismissInterstitials(page);
    const again = await find().catch(() => null);
    if (again && (again.hiddenNative || (again.found && !again.disabled))) {
      await press(again).catch(() => {});
      let second = await awaitCheckout(page, before, { guest: true, postal: false });
      if (second === "guest") second = (await asGuest()) ? "left" : "none";
      if (second !== "left" && !isCheckoutPageUrl(page.url())) {
        if (await page.evaluate(loginGateInPage, LOGIN_GATE_SOURCE).catch(() => false)) {
          addNote(page, SIGN_IN_NOTE);
          return;
        }
        throw new BuiltinStepError(`The checkout button ("${info.label}") was clicked twice, but the checkout page didn't open.`);
      }
    } else if (!isCheckoutPageUrl(page.url())) {
      throw new BuiltinStepError(`The checkout button ("${info.label}") was clicked, but the checkout page didn't open.`);
    }
  }
  await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  // A sign-in step between cart and checkout: continue as a guest when the store offers it.
  if (!isCheckoutPageUrl(page.url()) || /login|sign-?in|account|anmelden|connexion|identif/i.test(page.url())) {
    if (await page.evaluate(guestInPage, GUEST_CHECKOUT_SOURCE).catch(() => false)) {
      await clickMarked(page, '[data-sg-guest="1"]').catch(() => {});
      await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => {});
      await page.waitForLoadState("networkidle", { timeout: 4_000 }).catch(() => {});
    } else if (await page.evaluate(loginGateInPage, LOGIN_GATE_SOURCE).catch(() => false)) {
      addNote(page, SIGN_IN_NOTE);
    }
  }
}

/** Opens the store's cart page itself (not a drawer), from its cart link. */
async function gotoCartPage(page: Page): Promise<boolean> {
  const target = await page.evaluate(cartTargetInPage, { cartPath: CART_PATH_SOURCE, cartWord: CART_WORD_SOURCE }).catch(() => null);
  if (!target?.url) return false;
  await page.goto(target.url, { waitUntil: "domcontentloaded", timeout: 15_000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  return onCartPage(page);
}

async function checkoutStep(page: Page): Promise<void> {
  // A mini cart's or an upsell page's "Checkout" often opens the cart page rather than checkout:
  // then go on from the cart's own checkout button.
  for (let hop = 0; hop < 3; hop++) {
    const from = page.url();
    try {
      await checkoutOnce(page);
    } catch (err) {
      // A mini cart that closed or a popup in the way (free samples, an upsell): once, from the cart page.
      if (hop > 0 || !(err instanceof BuiltinStepError) || (await onCartPage(page)) || !(await gotoCartPage(page))) throw err;
      continue;
    }
    if (isCheckoutPageUrl(page.url()) || !(await onCartPage(page))) return;
    if ((stepNotes.get(page) ?? []).includes(SIGN_IN_NOTE)) return;
    if (hop > 0 && page.url().split(/[?#]/)[0] === from.split(/[?#]/)[0]) break;
  }
  throw new BuiltinStepError("The checkout button only led back to the cart page, and the checkout page didn't open.");
}

// ---------------------------------------------------------------------------------------------
// Cookie banner
// ---------------------------------------------------------------------------------------------

/** Tags an accept button inside a consent banner, including banners drawn in open shadow roots. */
export function acceptButtonInPage(src: string): boolean {
  const ACCEPT = new RegExp(src, "iu");
  const BANNER = /cookie|consent|gdpr|privacy|cmp|didomi|onetrust|usercentrics|cookiebot|klaro|iubenda|termly|osano|truste|quantcast|sourcepoint|axeptio|tarteaucitron|complianz|borlabs|shopify-pc/i;
  const BANNER_TEXT = /cookie|consent|datenschutz|privacidad|confidentialite|privacy/i;
  const all: Element[] = [];
  const visit = (root: Document | ShadowRoot) => {
    for (const el of Array.from(root.querySelectorAll("*"))) {
      all.push(el);
      if (el.shadowRoot) visit(el.shadowRoot);
    }
  };
  visit(document);
  document.querySelectorAll("[data-sg-accept]").forEach((e) => e.removeAttribute("data-sg-accept"));
  const inBanner = (el: Element) => {
    let a: Element | null = el;
    for (let i = 0; a && i < 12; i++) {
      const ident = `${a.id} ${typeof (a as HTMLElement).className === "string" ? (a as HTMLElement).className : ""} ${a.getAttribute("aria-label") ?? ""} ${a.tagName}`;
      if (BANNER.test(ident)) return true;
      // A small box whose own words are about cookies (a banner without telling ids or classes).
      const text = (a as HTMLElement).innerText ?? "";
      if (i >= 1 && text.length < 1_500 && BANNER_TEXT.test(text)) return true;
      a = a.parentElement ?? ((a.getRootNode() as ShadowRoot).host ?? null);
    }
    return false;
  };
  const BUTTONISH = 'button, [role="button"], [role="link"], a, input[type="button"], input[type="submit"], [onclick], [tabindex]';
  const button = all.find((el) => {
    const native = el.matches(BUTTONISH);
    // Custom banners draw buttons as plain spans or divs with a pointer cursor.
    if (!native && !/^(SPAN|DIV|P|LI)$/.test(el.tagName)) return false;
    const r = (el as HTMLElement).getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || window.getComputedStyle(el).visibility === "hidden") return false;
    const t = ((el as HTMLElement).innerText || (el as HTMLInputElement).value || el.getAttribute("aria-label") || "")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    if (!(t.length > 0 && t.length <= 50 && ACCEPT.test(t))) return false;
    if (!native && (window.getComputedStyle(el).cursor !== "pointer" || el.querySelector(BUTTONISH))) return false;
    return inBanner(el);
  });
  if (!button) return false;
  button.setAttribute("data-sg-accept", "1");
  return true;
}

async function acceptCookiesStep(page: Page): Promise<void> {
  await wakePage(page);
  // Banners often load a few seconds after the page (region checks, consent scripts): wait up to ~6s.
  const until = Date.now() + 6_000;
  do {
    const r = await detectAndClickCmp(page, "accept").catch(() => ({ detected: null, clicked: false }));
    if (r.clicked) break;
    if (await page.evaluate(acceptButtonInPage, ACCEPT_COOKIES_SOURCE).catch(() => false)) {
      await clickMarked(page, '[data-sg-accept="1"]').catch(() => {});
      break;
    }
    if (r.detected) break; // A banner without an accept button SignalGuard recognises.
    await page.waitForTimeout(700);
  } while (Date.now() < until);
  // No banner: consent is already stored, or the store shows none in this region. Nothing to do.
  await page.waitForTimeout(800);
}

// ---------------------------------------------------------------------------------------------

/** Runs a built-in step. Throws BuiltinStepError (or OptionsSoldOutError) with a reason to show. */
/**
 * Picks options, giving a picker that renders late a few seconds: pages hydrate after load, and a
 * country or currency switch (after the cookie banner, say) reloads the product page.
 */
const NOTHING_TO_CHOOSE_NOTE =
  "No size or option picker was found, and the Add to cart button was ready, so the size step had nothing to choose. Remove it if the product has no options.";

async function chooseOptionsPatiently(page: Page): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await chooseOptions(page);
      return;
    } catch (err) {
      const noPicker = !(err instanceof OptionsSoldOutError) && /No size or option picker/.test((err as Error).message);
      // A product with its option already chosen (or none to choose): the add button is ready, so go on.
      if (noPicker && attempt >= 1 && (await addReady(page))) {
        addNote(page, NOTHING_TO_CHOOSE_NOTE);
        return;
      }
      if (attempt >= 2 || !noPicker) throw err;
      await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => {});
      await page.waitForTimeout(1_500);
      await wakePage(page);
      await dismissInterstitials(page);
    }
  }
}

export async function runBuiltinStep(page: Page, selector: BuiltinSelector): Promise<void> {
  // The previous step may have started a navigation (a cookie banner that reloads the page): let it land.
  await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => {});
  switch (selector) {
    case BUILTIN_FIRST_AVAILABLE_OPTION:
      await wakePage(page);
      await chooseOptionsPatiently(page);
      return;
    case BUILTIN_ACCEPT_COOKIES:
      return acceptCookiesStep(page);
    case BUILTIN_ADD_TO_CART:
      return addToCartStep(page);
    case BUILTIN_OPEN_CART:
      return openCartStep(page);
    case BUILTIN_CHECKOUT:
      return checkoutStep(page);
  }
}
