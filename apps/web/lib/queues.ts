/**
 * Push job envelopes onto the sg-journey-runs Cloudflare Queue over the Queues REST API.
 * Batches of at most 100 messages, the API's per-request limit.
 */
export async function enqueueJourneyJobs(jobs: unknown[]): Promise<{ sent: number; failedIndexes: number[] }> {
  const accountId = process.env.CF_ACCOUNT_ID;
  const queueId = process.env.CF_JOURNEY_QUEUE_ID;
  const token = process.env.CF_QUEUES_API_TOKEN;
  if (!accountId || !queueId || !token) {
    throw new Error("Missing CF_ACCOUNT_ID, CF_JOURNEY_QUEUE_ID or CF_QUEUES_API_TOKEN");
  }

  // CF_API_BASE_URL only exists so local tests can point at a stand-in instead of the real queue.
  const apiBase = (process.env.CF_API_BASE_URL || "https://api.cloudflare.com/client/v4").replace(/\/+$/, "");
  const url = `${apiBase}/accounts/${accountId}/queues/${queueId}/messages/batch`;
  let sent = 0;
  const failedIndexes: number[] = [];

  for (let start = 0; start < jobs.length; start += 100) {
    const chunk = jobs.slice(start, start + 100);
    let ok = false;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: chunk.map((body) => ({ body, content_type: "json" })) }),
        signal: AbortSignal.timeout(10_000),
      });
      ok = res.ok;
    } catch {
      ok = false;
    }
    if (ok) sent += chunk.length;
    else chunk.forEach((_, i) => failedIndexes.push(start + i));
  }
  return { sent, failedIndexes };
}
