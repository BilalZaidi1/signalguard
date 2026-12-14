import { buildDigestHeadline, type DigestStats } from "@signalguard/core";

const FOOTER = "24/7 Conversion & Consent Monitoring by SignalGuard";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function sendDigestSlack(webhookUrl: string, stats: DigestStats, dashboardUrl: string): Promise<boolean> {
  const status = stats.openIncidents === 0 ? ":large_green_circle: All monitored funnels healthy" : `:red_circle: ${stats.openIncidents} open incident(s)`;
  const body = JSON.stringify({
    text: `SignalGuard weekly digest — ${buildDigestHeadline(stats)}`,
    blocks: [
      { type: "header", text: { type: "plain_text", text: `Weekly tracking health · ${stats.workspaceName}` } },
      { type: "section", text: { type: "mrkdwn", text: `${status}\n${buildDigestHeadline(stats)}` } },
      {
        type: "actions",
        elements: [{ type: "button", text: { type: "plain_text", text: "Open dashboard" }, url: dashboardUrl }],
      },
      { type: "context", elements: [{ type: "mrkdwn", text: FOOTER }] },
    ],
  });
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(5_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendDigestEmail(to: string[], stats: DigestStats, dashboardUrl: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || to.length === 0) return false;

  const row = (label: string, value: number) =>
    `<tr><td style="padding:8px 0;color:#52525B;font-size:13px;">${label}</td><td style="padding:8px 0;text-align:right;font-weight:600;font-size:14px;">${value}</td></tr>`;

  const html = `
    <div style="font-family:Inter,system-ui,sans-serif;background:#FAFAFA;padding:28px;color:#09090B;">
      <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E4E4E7;border-radius:10px;padding:24px;">
        <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${stats.openIncidents === 0 ? "#059669" : "#DC2626"};">
          ${stats.openIncidents === 0 ? "All funnels healthy" : `${stats.openIncidents} open incident(s)`}
        </div>
        <h2 style="margin:8px 0 4px;font-size:20px;">Weekly tracking health · ${escapeHtml(stats.workspaceName)}</h2>
        <p style="font-size:14px;line-height:1.5;color:#52525B;margin:0 0 16px;">${escapeHtml(buildDigestHeadline(stats))}</p>
        <table style="width:100%;border-collapse:collapse;border-top:1px solid #E4E4E7;">
          ${row("Domains monitored", stats.domainsMonitored)}
          ${row("Domains healthy", stats.domainsHealthy)}
          ${row("Journey runs (7 days)", stats.runsExecuted)}
          ${row("Open critical consent leaks", stats.criticalLeaks)}
          ${row("Incidents resolved (7 days)", stats.incidentsResolved)}
        </table>
        <a href="${dashboardUrl}" style="display:inline-block;margin-top:20px;background:#09090B;color:#FFFFFF;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:13px;font-weight:500;">Open dashboard</a>
        <p style="margin-top:24px;font-size:11px;color:#A1A1AA;">${FOOTER}</p>
      </div>
    </div>`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        from: "SignalGuard Digest <digest@signalguard.dev>",
        to,
        subject: `Weekly tracking health: ${buildDigestHeadline(stats)}`,
        html,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
