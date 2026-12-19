import type { BrowserContext } from "playwright";

/**
 * esbuild (used by wrangler and tsx) wraps named functions in `__name(fn, "name")` when keepNames is on.
 * Functions passed to page.evaluate run in the page, where that helper does not exist, so they throw
 * "ReferenceError: __name is not defined". Define a no-op helper in every page before any script runs.
 */
const NAME_SHIM = "globalThis.__name = globalThis.__name || function (f) { return f; };";

/**
 * The browser identifies as the shopper's system (Windows Chrome by default), but runs on a Linux
 * server, so navigator.platform said "Linux x86_64". Some stores' speed scripts treat that as a page
 * speed test and switch off every other script, leaving Add to cart broken for SignalGuard only. Report
 * the platform that matches the user agent, so stores render the page their shoppers get.
 */
const PLATFORM_SHIM = `(() => {
  try {
    const ua = navigator.userAgent;
    const platform = /Windows/.test(ua) ? "Win32" : /Macintosh/.test(ua) ? "MacIntel" : /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : null;
    if (platform && navigator.platform !== platform) {
      Object.defineProperty(Navigator.prototype, "platform", { get: () => platform, configurable: true });
    }
  } catch (e) {}
})();`;

/** Runs in every page of the context before the page's own scripts. Call once per new context. */
export async function installEvaluateShim(context: BrowserContext): Promise<void> {
  await context.addInitScript(`${NAME_SHIM}\n${PLATFORM_SHIM}`);
}
