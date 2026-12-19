// Built-in steps: the common steps of a checkout, done by SignalGuard's own code on every run
// instead of by a CSS selector compiled once. They find the element afresh each time (in any
// language and on any platform), so a redesign doesn't break them and they need no AI.

import { isAddToCartLabel, isCheckoutLabel } from "./commerce-words.ts";

/**
 * Steps written as "Select the first available size" run with a built-in option picker
 * on every run (it skips sold-out sizes), instead of a selector compiled once.
 */
export const FIRST_AVAILABLE_OPTION_STEP = /^select (the )?first (available|in[- ]stock)\b/i;
/** Stored in place of a CSS selector for those steps. */
export const BUILTIN_FIRST_AVAILABLE_OPTION = "sg:first-available-option";

export const BUILTIN_ACCEPT_COOKIES = "sg:accept-cookies";
export const BUILTIN_ADD_TO_CART = "sg:add-to-cart";
export const BUILTIN_OPEN_CART = "sg:open-cart";
export const BUILTIN_CHECKOUT = "sg:checkout";

export type BuiltinSelector =
  | typeof BUILTIN_FIRST_AVAILABLE_OPTION
  | typeof BUILTIN_ACCEPT_COOKIES
  | typeof BUILTIN_ADD_TO_CART
  | typeof BUILTIN_OPEN_CART
  | typeof BUILTIN_CHECKOUT;

const ALL_BUILTINS = new Set<string>([BUILTIN_FIRST_AVAILABLE_OPTION, BUILTIN_ACCEPT_COOKIES, BUILTIN_ADD_TO_CART, BUILTIN_OPEN_CART, BUILTIN_CHECKOUT]);

export function isBuiltinSelector(selector: string | null | undefined): selector is BuiltinSelector {
  return Boolean(selector && ALL_BUILTINS.has(selector));
}

/** How the scan writes each built-in step. The patterns below also accept everyday variations. */
export const BUILTIN_STEP_TEXT = {
  acceptCookies: "Accept the cookie banner",
  addToCart: "Add the product to the cart",
  openCart: "Go to the cart",
  checkout: "Go to checkout",
} as const;

const ACCEPT_COOKIES_STEP =
  /^(click |tap |press )?(accept|allow|agree)\b.*\b(cookies?|consent|banner|tracking)\b|^accept (all|the)( cookies?| cookie banner)?$|^(dismiss|close) the cookie banner by accepting/i;
const ADD_TO_CART_STEP = /^add (the |this |an? |one )?(product|item|it)\b|^add (it )?to (the )?(shopping )?(cart|bag|basket)\b/i;
const OPEN_CART_STEP = /^(open|go to|view|visit|show) (the |my )?(shopping |mini[- ]?)?(cart|bag|basket)( page| drawer| icon)?$/i;
const CHECKOUT_STEP = /^((go|proceed|continue|move on) to|start|open|begin) (the )?(secure )?check ?out( page)?$/i;
/** "Click the Add to Bag button", "Tap “Checkout”". */
const CLICK_LABEL = /^(click|tap|press|hit)( on)? (the )?["“'«]?(.+?)["”'»]?( button| link| cta)?$/i;

/** The built-in a plain-English step stands for, or null for a step that needs a selector. */
export function builtinStepFor(instruction: string): BuiltinSelector | null {
  const t = instruction.trim().replace(/[.!]+$/, "");
  if (FIRST_AVAILABLE_OPTION_STEP.test(t)) return BUILTIN_FIRST_AVAILABLE_OPTION;
  if (ACCEPT_COOKIES_STEP.test(t)) return BUILTIN_ACCEPT_COOKIES;
  if (ADD_TO_CART_STEP.test(t)) return BUILTIN_ADD_TO_CART;
  if (OPEN_CART_STEP.test(t)) return BUILTIN_OPEN_CART;
  if (CHECKOUT_STEP.test(t)) return BUILTIN_CHECKOUT;
  const label = t.match(CLICK_LABEL)?.[4];
  if (label) {
    if (isAddToCartLabel(label)) return BUILTIN_ADD_TO_CART;
    if (isCheckoutLabel(label)) return BUILTIN_CHECKOUT;
  }
  return null;
}

/** Shown in the builder and on run pages instead of the stored token. */
export function describeBuiltinSelector(selector: string): string | null {
  switch (selector) {
    case BUILTIN_FIRST_AVAILABLE_OPTION:
      return "built-in: picks the first in-stock size or option on every run";
    case BUILTIN_ACCEPT_COOKIES:
      return "built-in: accepts the cookie banner if one is shown";
    case BUILTIN_ADD_TO_CART:
      return "built-in: finds the product's Add to cart button on every run";
    case BUILTIN_OPEN_CART:
      return "built-in: opens the store's cart page";
    case BUILTIN_CHECKOUT:
      return "built-in: clicks the cart's checkout button, never a payment button";
    default:
      return null;
  }
}
