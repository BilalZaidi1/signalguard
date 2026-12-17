import { buildDigestHeadline, type DigestStats } from "@signalguard/core";
import { emailText, escapeHtml, renderEmail, sendEmail, statRows } from "./email";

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
  const headline = buildDigestHeadline(stats);
  const { html, text } = renderEmail({
    preheader: headline,
    eyebrow: stats.openIncidents === 0 ? "All funnels healthy" : `${stats.openIncidents} open incident${stats.openIncidents === 1 ? "" : "s"}`,
    eyebrowColor: stats.openIncidents === 0 ? "#3d6b51" : "#d93a3f",
    title: `Your week in tracking health · ${stats.workspaceName}`,
    body:
      emailText.p(escapeHtml(headline)) +
      statRows([
        ["Domains monitored", stats.domainsMonitored],
        ["Domains healthy", stats.domainsHealthy],
        ["Journey runs (7 days)", stats.runsExecuted],
        ["Open critical consent leaks", stats.criticalLeaks],
        ["Incidents resolved (7 days)", stats.incidentsResolved],
      ]),
    ctaLabel: "Open dashboard",
    ctaUrl: dashboardUrl,
    footer: `${FOOTER}. You get this every Monday; change the time in Settings.`,
    logo: logoUrl ? { url: logoUrl, alt: stats.workspaceName } : null,
  });
  const res = await sendEmail({ to, subject: `Weekly tracking health: ${headline}`, html, text });
  return res.ok;
}
