import { buildDigestHeadline, type DigestStats } from "@signalguard/core";
import { emailShell, escapeHtml, sendEmail } from "./email";

const FOOTER = "24/7 Conversion & Consent Monitoring by SignalGuard";


export async function sendDigestSlack(webhookUrl: string, stats: DigestStats, dashboardUrl: string, logoUrl?: string | null): Promise<boolean> {
  const status = stats.openIncidents === 0 ? ":large_green_circle: All monitored funnels healthy" : `:red_circle: ${stats.openIncidents} open incident(s)`;
  const brand = logoUrl
    ? [{ type: "context", elements: [{ type: "image", image_url: logoUrl, alt_text: stats.workspaceName }, { type: "mrkdwn", text: `*${stats.workspaceName}*` }] }]
    : [];
  const body = JSON.stringify({
    text: `SignalGuard weekly digest — ${buildDigestHeadline(stats)}`,
    blocks: [
      ...brand,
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

export async function sendDigestEmail(to: string[], stats: DigestStats, dashboardUrl: string, logoUrl?: string | null): Promise<boolean> {
  const row = (label: string, value: number) =>
    `<tr><td style="padding:9px 0;color:#5f5f5b;font-size:14px;border-bottom:1px solid #e6e5e0;">${label}</td><td style="padding:9px 0;text-align:right;font-weight:700;font-size:15px;border-bottom:1px solid #e6e5e0;">${value}</td></tr>`;
  const html = emailShell({
    eyebrow: stats.openIncidents === 0 ? "All funnels healthy" : `${stats.openIncidents} open incident(s)`,
    eyebrowColor: stats.openIncidents === 0 ? "#3d6b51" : "#e5484d",
    title: `Weekly tracking health · ${stats.workspaceName}`,
    body: `<p style="font-size:15px;line-height:1.55;color:#5f5f5b;margin:0 0 14px;">${escapeHtml(buildDigestHeadline(stats))}</p>
      <table style="width:100%;border-collapse:collapse;">
        ${row("Domains monitored", stats.domainsMonitored)}
        ${row("Domains healthy", stats.domainsHealthy)}
        ${row("Journey runs (7 days)", stats.runsExecuted)}
        ${row("Open critical consent leaks", stats.criticalLeaks)}
        ${row("Incidents resolved (7 days)", stats.incidentsResolved)}
      </table>`,
    ctaLabel: "Open dashboard",
    ctaUrl: dashboardUrl,
    footer: FOOTER,
    logo: logoUrl ? { url: logoUrl, alt: stats.workspaceName } : null,
  });
  const res = await sendEmail({ to, subject: `Weekly tracking health: ${buildDigestHeadline(stats)}`, html });
  return res.ok;
}
