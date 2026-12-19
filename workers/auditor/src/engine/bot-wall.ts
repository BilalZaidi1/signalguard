// Recognises the bot walls stores put in front of headless browsers, so a scan, calibration or run that
// meets one says who blocked it and what the store owner can do, instead of failing on a missing button.

import type { Page, Response } from "playwright";

export interface BotWall {
  /** Who drew the wall, e.g. "Cloudflare", "DataDome", or "The store's firewall". */
  vendor: string;
  /** Short label stored with a run, e.g. "DataDome (HTTP 403)". */
  signature: string;
  /** The store is closed behind a password page rather than a firewall. */
  passwordProtected: boolean;
}

interface PageSignals {
  title: string;
  text: string;
  html: string;
  url: string;
  passwordForm: boolean;
}

function pageSignalsInPage(): PageSignals {
  const html = document.documentElement?.outerHTML ?? "";
  return {
    title: (document.title || "").toLowerCase(),
    text: (document.body?.innerText ?? "").slice(0, 3_000).toLowerCase(),
    html: html.length > 60_000 ? html.slice(0, 60_000) : html,
    url: location.href,
    passwordForm: Boolean(document.querySelector('form[action$="/password"], form#login_form input[name="password"]')),
  };
}

const VENDORS: Array<{ vendor: string; test: (h: Record<string, string>, s: PageSignals) => boolean }> = [
  {
    vendor: "Cloudflare",
    test: (h, s) =>
      h["cf-mitigated"] === "challenge" ||
      /just a moment|attention required|checking your browser/.test(s.title) ||
      /challenges\.cloudflare\.com|id="challenge-(running|form|stage)"|cf-turnstile|cf_chl_opt/.test(s.html) ||
      (/cloudflare/.test(h["server"] ?? "") && /sorry, you have been blocked|you are unable to access/.test(s.text)),
  },
  {
    vendor: "DataDome",
    test: (h, s) => "x-datadome" in h || "x-dd-b" in h || /captcha-delivery\.com|datadome/.test(s.html),
  },
  {
    vendor: "HUMAN (PerimeterX)",
    test: (_h, s) => /px-captcha|px-cdn\.net|perimeterx|_pxappid|human security/i.test(s.html) || /press (&|and) hold/.test(s.text),
  },
  {
    vendor: "Imperva",
    test: (h, s) => "x-iinfo" in h || /incapsula/i.test(h["x-cdn"] ?? "") || /_incapsula_resource|incapsula incident id/i.test(s.html),
  },
  {
    vendor: "Akamai",
    test: (h, s) =>
      (/akamaighost/i.test(h["server"] ?? "") && /access denied/.test(s.title)) ||
      (/access denied/.test(s.title) && /reference #\d+\.[0-9a-f]+/.test(s.text)),
  },
  {
    vendor: "Sucuri",
    test: (h, s) => "x-sucuri-id" in h || /sucuri website firewall/.test(s.title),
  },
  {
    vendor: "AWS WAF",
    test: (h, s) => "x-amzn-waf-action" in h || /awswaf|aws-waf-token|token\.awswaf\.com/.test(s.html),
  },
  {
    vendor: "Kasada",
    test: (h) => Object.keys(h).some((k) => k.startsWith("x-kpsdk")),
  },
];

const GENERIC_BLOCK =
  /access denied|access to this page has been denied|forbidden|request blocked|you have been blocked|verify (that )?you are (a )?human|are you a robot|unusual traffic|captcha|bot detected|automated (access|requests)|zugriff verweigert|accès refusé|acceso denegado/;

/**
 * Looks at the page the browser landed on. Returns null for a normal store page. Call it right after
 * page.goto, with the navigation's response.
 */
export async function detectBotWall(page: Page, res: Response | null): Promise<BotWall | null> {
  const status = res?.status() ?? 200;
  const headers = res?.headers() ?? {};
  const s = await page.evaluate(pageSignalsInPage).catch(() => null);
  if (!s) return null;

  // A Shopify store that is not open yet (or closed for a drop) shows a password page.
  if (s.passwordForm && /\/password(\?|$)/.test(new URL(s.url).pathname + new URL(s.url).search)) {
    return { vendor: "Password page", signature: "Store password page", passwordProtected: true };
  }

  for (const v of VENDORS) {
    if (!v.test(headers, s)) continue;
    // A store can load a vendor's script on every normal page: only a block or challenge counts.
    const blocked = status === 403 || status === 429 || status === 503 || headers["cf-mitigated"] === "challenge" || s.text.length < 1_500 || GENERIC_BLOCK.test(s.title);
    if (blocked) return { vendor: v.vendor, signature: `${v.vendor} (HTTP ${status})`, passwordProtected: false };
  }
  if ((status === 403 || status === 429) && (s.text.length < 1_500 || GENERIC_BLOCK.test(`${s.title} ${s.text}`))) {
    return { vendor: "The store's firewall", signature: `HTTP ${status} block`, passwordProtected: false };
  }
  if (s.text.length < 600 && GENERIC_BLOCK.test(`${s.title} ${s.text}`) && /captcha|robot|human|blocked/.test(`${s.title} ${s.text}`)) {
    return { vendor: "The store's firewall", signature: `Bot check (HTTP ${status})`, passwordProtected: false };
  }
  return null;
}

/** What to tell the store owner about a wall. */
export function explainBotWall(wall: BotWall): string {
  if (wall.passwordProtected) {
    return "The store is behind a password page, so SignalGuard can't see it. Open the store to the public, or start from a page that isn't password-protected.";
  }
  return `${wall.vendor} blocked SignalGuard's browser. Let it through with the secret header under Bot protection on this domain's page.`;
}
