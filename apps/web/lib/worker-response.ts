/** What a failed call to the browser Worker means, worded for the dashboard. */
export interface WorkerFailure {
  code: "BROWSER_BUSY" | "WORKER_LIMIT" | "WORKER_ERROR";
  message: string;
  /** HTTP status for the dashboard's API response. */
  status: number;
  /** Worth one automatic retry: the browser pool was only busy. */
  retryable: boolean;
}

/**
 * Reads a non-2xx reply from the Worker. Two 503s look alike but mean different things: the
 * Worker's own JSON reply when no browser could start (busy, try again), and Cloudflare's HTML
 * error page when the Worker ran out of CPU time or memory on a heavy store (error 1102), which a
 * retry would only repeat.
 */
export async function readWorkerFailure(res: Response, what: "scan" | "calibration"): Promise<WorkerFailure> {
  const text = await res.text().catch(() => "");
  if ((res.headers.get("content-type") ?? "").includes("application/json")) {
    try {
      const body = JSON.parse(text) as { error?: { code?: string; message?: string } };
      if (body.error?.code === "BROWSER_UNAVAILABLE") {
        return { code: "BROWSER_BUSY", message: body.error.message ?? "All browsers are busy right now. Try again in a minute.", status: 503, retryable: true };
      }
    } catch {
      // fall through
    }
  }
  if (/exceeded (resource|cpu|memory)|error 1102/i.test(text)) {
    const next =
      what === "scan"
        ? "Paste a product page into Start from a product page and scan again: that skips the catalog search."
        : "Try again with fewer steps, or start from a lighter page.";
    return {
      code: "WORKER_LIMIT",
      message: `The ${what} was stopped: this store's pages needed more computing time than SignalGuard's browser allows for one ${what}. ${next}`,
      status: 503,
      retryable: false,
    };
  }
  if (res.status === 503) {
    return { code: "BROWSER_BUSY", message: "All browsers are busy right now. Try again in a minute.", status: 503, retryable: true };
  }
  return { code: "WORKER_ERROR", message: `The browser worker returned HTTP ${res.status}.`, status: 502, retryable: false };
}
