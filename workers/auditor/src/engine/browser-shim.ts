import type { BrowserContext } from "playwright";

/**
 * esbuild (used by wrangler and tsx) wraps named functions in `__name(fn, "name")` when keepNames is on.
 * Functions passed to page.evaluate run in the page, where that helper does not exist, so they throw
 * "ReferenceError: __name is not defined". Define a no-op helper in every page before any script runs.
 */
export async function installEvaluateShim(context: BrowserContext): Promise<void> {
  await context.addInitScript("globalThis.__name = globalThis.__name || function (f) { return f; };");
}
