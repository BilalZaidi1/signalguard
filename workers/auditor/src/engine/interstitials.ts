import type { Locator, Page } from "playwright";

export interface InterstitialScan {
  /** Popups found that block the page. */
  overlays: number;
  /** Close controls tagged with data-sg-close="1".."n". */
  marked: number;
  /** Popups (and their empty backdrops) hidden in this pass. */
  hidden: number;
  /** A cookie banner is on screen: Escape must not be pressed, some banners treat it as an answer. */
  cmpVisible: boolean;
}

/**
 * Runs inside the page: page.evaluate serialises this function, so it must stay
 * self-contained (no outer helpers or imports).
 *
 * Finds popups that block the page, such as newsletter and SMS sign-ups, discount offers, app
 * banners and country pickers, and tags their close control with data-sg-close. Cookie banners
 * are never touched: answering one is a consent decision a journey makes on purpose. Cart drawers
 * and "added to bag" dialogs are left open too, since a journey may use them.
 *
 * `keep` is the element a step wants. Whatever is drawn over its centre (a fixed or sticky
 * layer) counts as blocking, even a cart dialog. With `hide`, popups that are still open are
 * hidden instead, along with their empty backdrops.
 */
export function scanInterstitials(arg: [unknown, boolean]): InterstitialScan {
  const keepEl = arg[0] instanceof Element ? arg[0] : null;
  const hide = arg[1];
  const CMP_KNOWN =
    '#onetrust-consent-sdk, #onetrust-banner-sdk, #CybotCookiebotDialog, #usercentrics-root, #usercentrics-cmp-ui, #truste-consent-track, #truste-consent-content, .truste_overlay, .qc-cmp2-container, #didomi-host, #iubenda-cs-banner, .cky-consent-container, .cc-window, .osano-cm-window, #shopify-pc__banner';
  const CMP = `${CMP_KNOWN}, [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="gdpr" i], [class*="gdpr" i], [aria-label*="cookie" i]`;
  // Inside a popup, only a cookie widget makes it a cookie banner: newsletter forms carry their own
  // "consent" or "gdpr" checkbox for the marketing opt-in.
  const CMP_INSIDE = `${CMP_KNOWN}, [id*="cookie" i], [class*="cookie" i], [aria-label*="cookie" i]`;
  const CMP_TEXT = /\bcookies?\b|\bgdpr\b|\bccpa\b|tracking technolog|do not sell/i;
  const OVERLAY =
    '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open], .modal.show, .modal.in, .modal.is-open, [class*="popup" i], [id*="popup" i], [class*="newsletter" i], [id*="newsletter" i], [class*="klaviyo" i], [class*="privy" i], [class*="omnisend" i], [class*="justuno" i], [class*="wisepops" i], [class*="optinmonster" i], [id*="attentive" i], [id*="postscript" i], [class*="lightbox" i], [class*="interstitial" i]';
  const CLOSE =
    'button[aria-label*="close" i], [role="button"][aria-label*="close" i], a[aria-label*="close" i], button[aria-label*="dismiss" i], button[title*="close" i], [data-dismiss="modal"], [data-bs-dismiss="modal"], .btn-close, button.close, [class*="close" i]';
  const CLOSE_TEXT = /^(×|✕|✖|╳|x|close|close dialog|close popup|no,? thanks?|no thank you|not now|maybe later|dismiss|skip|i'?ll pass|ok|okay|got it|understood|d'accord|verstanden|entendido|capito|begrepen)$/i;
  // A short notice ("Select a ZIP code before continuing") with only an OK button.
  const NOTICE_BUTTON = /^(ok|okay|got it|understood|close|d'accord|verstanden|entendido|capito|begrepen)$/i;
  const CART =
    /checkout|check out|subtotal|sub-total|your (shopping )?(cart|bag|basket)|view (cart|bag|basket)|shopping (cart|bag)|added to (your )?(cart|bag|basket)|order summary|cart total/i;
  const MARKETING =
    /newsletter|subscribe|subscription|sign ?up|join (our|the|us)|e-?mails?\b|\bsms\b|text messages|% ?off|discount|offer|promo|coupon|voucher|giveaway|\bspin\b|\bwin\b|exclusive|early access|stay in the loop|in the know|unlock|get the app|download (our|the) app|open in (the )?app|first order|welcome|free samples?|choose (your )?samples?|free gift|complimentary|gift with purchase|don'?t forget|before (you )?(go|leave|check ?out|checking out)/i;
  const REGION =
    /ship(ping)? to|deliver(y|ing)? to|(choose|select|change) (your )?(country|region|location|language)|you('re| are) (visiting|browsing|shopping) from|looks like you|stay on|go to (the )?\w+ (site|store)|\bcurrency\b/i;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const style = (el: Element) => window.getComputedStyle(el);
  const shown = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = style(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
  };
  const coverage = (el: Element) => {
    const r = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    return (w * h) / (vw * vh);
  };
  const text = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
  // The page root doesn't count: some stores put a cookie class on <html> or <body> (e.g. "csm-cookie-embed").
  const root = (el: Element) => el === document.documentElement || el === document.body;
  const closestCmp = (el: Element) => {
    for (let a: Element | null = el; a && !root(a); a = a.parentElement) if (a.matches(CMP)) return true;
    return false;
  };
  const isCmp = (el: Element) => closestCmp(el) || Boolean(el.querySelector(CMP_INSIDE)) || CMP_TEXT.test(text(el).slice(0, 1500));
  const layered = (el: Element) => {
    const p = style(el).position;
    return p === "fixed" || p === "absolute" || p === "sticky" || el.matches('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog');
  };

  document.querySelectorAll("[data-sg-close]").forEach((e) => e.removeAttribute("data-sg-close"));
  const cmpVisible = Array.from(document.querySelectorAll(CMP)).some((c) => !root(c) && shown(c) && coverage(c) > 0.02);

  // 1. Popups that announce themselves (dialogs, modals, newsletter widgets).
  const candidates = Array.from(document.querySelectorAll(OVERLAY)).filter((o) => {
    if (!shown(o) || !layered(o) || (keepEl && o.contains(keepEl))) return false;
    const t = text(o);
    if (t.length > 3000 || isCmp(o) || CART.test(t)) return false;
    // A small notice box ("Select a ZIP code before continuing") with only an OK button.
    const notice =
      t.length <= 200 &&
      o.matches('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog') &&
      !o.querySelector("input:not([type='hidden']), select, textarea") &&
      Array.from(o.querySelectorAll('button, [role="button"]')).some((b) => NOTICE_BUTTON.test(text(b)));
    if (notice) return coverage(o) >= 0.01;
    if (coverage(o) < 0.15) return false;
    return MARKETING.test(t) || REGION.test(t) || t.length < 40;
  });

  // 2. Whatever is drawn over the element a step wants, when that step's click was blocked.
  if (keepEl) {
    const r = keepEl.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (hit && hit !== keepEl && !keepEl.contains(hit) && !hit.contains(keepEl)) {
      let cover: Element | null = null;
      for (let el: Element | null = hit; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        const p = style(el).position;
        if (p === "fixed" || p === "sticky") cover = el;
      }
      if (cover && !cover.contains(keepEl) && !cover.matches('header, nav, [role="banner"], [role="navigation"]') && !isCmp(cover)) {
        candidates.push(cover);
      }
    }
  }

  const overlays = candidates.filter((o, i) => candidates.indexOf(o) === i && !candidates.some((p) => p !== o && p.contains(o)));
  let marked = 0;
  let hidden = 0;
  for (const o of overlays) {
    if (hide) {
      (o as HTMLElement).style.setProperty("display", "none", "important");
      hidden++;
      continue;
    }
    const closer =
      Array.from(o.querySelectorAll(CLOSE)).find((c) => shown(c) && !(keepEl && c.contains(keepEl))) ??
      Array.from(o.querySelectorAll('button, a, [role="button"], span')).find(
        (b) => shown(b) && CLOSE_TEXT.test((text(b) || b.getAttribute("aria-label") || "").trim())
      );
    if (closer) closer.setAttribute("data-sg-close", String(++marked));
  }
  if (hide && hidden > 0) {
    // Backdrops are separate, empty full-screen layers (Bootstrap's .modal-backdrop and the like).
    const BACKDROP = '.modal-backdrop, [class*="backdrop" i], [class*="overlay" i], [class*="underlay" i], [class*="dimmer" i], [class*="mask" i]';
    for (const b of Array.from(document.querySelectorAll(BACKDROP))) {
      if (!shown(b) || coverage(b) < 0.5 || text(b).length > 2 || isCmp(b) || (keepEl && b.contains(keepEl))) continue;
      const p = style(b).position;
      if (p !== "fixed" && p !== "absolute") continue;
      (b as HTMLElement).style.setProperty("display", "none", "important");
      hidden++;
    }
  }
  return { overlays: overlays.length, marked, hidden, cmpVisible };
}

const NONE: InterstitialScan = { overlays: 0, marked: 0, hidden: 0, cmpVisible: false };

/**
 * Closes popups that cover the page: their close button first, then Escape (never while a
 * cookie banner is showing), and as a last resort hides them. Pass `keep` after a click was
 * blocked, so whatever covers that element is cleared too. Returns true when anything was found,
 * so the caller knows a retry is worth it.
 */
export async function dismissInterstitials(page: Page, keep?: Locator): Promise<boolean> {
  const scan = async (hide: boolean): Promise<InterstitialScan> => {
    const handle = keep ? await keep.elementHandle({ timeout: 1_000 }).catch(() => null) : null;
    try {
      return await page.evaluate(scanInterstitials, [handle, hide] as [unknown, boolean]);
    } catch {
      return NONE;
    } finally {
      await handle?.dispose().catch(() => {});
    }
  };

  const first = await scan(false);
  if (first.overlays === 0) return false;
  for (let i = 1; i <= first.marked; i++) {
    const closer = page.locator(`[data-sg-close="${i}"]`).first();
    await closer
      .click({ timeout: 1_500 })
      .catch(() => closer.evaluate((el) => (el as HTMLElement).click()))
      .catch(() => {});
  }
  await page.waitForTimeout(500);

  const second = await scan(false);
  if (second.overlays > 0 && !second.cmpVisible) {
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(400);
  }
  await scan(true);
  return true;
}

/** Playwright's error for a click that landed on another element. */
export function isClickIntercepted(err: unknown): boolean {
  return /intercepts pointer events/i.test(err instanceof Error ? err.message : String(err));
}
