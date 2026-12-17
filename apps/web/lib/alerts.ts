import { emailText, escapeHtml, renderEmail, sendEmail, statRows } from "./email";

export interface AlertPayload {
  type: "opened" | "resolved";
  severity: "critical" | "warning";
  hostname: string;
  journeyName: string;
  categoryLabel: string;
  executiveImpact: string;
  remediationSteps: string[];
  incidentUrl: string;
}

export async function dispatchSlackWebhook(
  webhookUrl: string,
  alert: AlertPayload
): Promise<boolean> {
  const color =
    alert.type === "resolved"
      ? "#16A34A"
      : alert.severity === "critical"
        ? "#DC2626"
        : "#D97706";

  const headerText =
    alert.type === "resolved"
      ? `RESOLVED · ${alert.hostname}`
      : `${alert.severity.toUpperCase()} · ${alert.hostname} (${alert.categoryLabel})`;

  const body = JSON.stringify({
    attachments: [
      {
        color,
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*${headerText}*\n_${alert.journeyName}_\n\n${alert.executiveImpact}`,
            },
          },
          ...(alert.type === "opened" && alert.remediationSteps.length > 0
            ? [
                {
                  type: "section",
                  text: {
                    type: "mrkdwn",
                    text: `*Recommended Fix:*\n${alert.remediationSteps
                      .slice(0, 3)
                      .map((s) => `• ${s}`)
                      .join("\n")}`,
                  },
                },
              ]
            : []),
          {
            type: "actions",
            elements: [
              {
                type: "button",
                text: {
                  type: "plain_text",
                  text: alert.type === "resolved" ? "View Recovery Run" : "View Trace & Copy Fix",
                },
                url: alert.incidentUrl,
                style: alert.type === "resolved" ? "primary" : "danger",
              },
            ],
          },
        ],
      },
    ],
  });

  // 1 attempt + 2 exponential retries, 5,000ms timeout per call
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body,
      });
      if (res.ok) return true;
    } catch {
      // retry
    } finally {
      clearTimeout(timer);
    }
    await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
  }
  return false;
}

export async function dispatchResendAlertEmail(
  recipientEmails: string[],
  alert: AlertPayload
): Promise<boolean> {
  const subject =
    alert.type === "resolved"
      ? `[SignalGuard RESOLVED] ${alert.hostname}: ${alert.categoryLabel}`
      : `[SignalGuard ${alert.severity.toUpperCase()}] ${alert.hostname}: ${alert.categoryLabel}`;
  const resolved = alert.type === "resolved";
  const color = resolved ? "#3d6b51" : alert.severity === "critical" ? "#d93a3f" : "#b88a00";
  const steps =
    !resolved && alert.remediationSteps.length > 0
      ? `<p style="margin:22px 0 8px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8d8c86;">How to fix it</p>
         <ol style="margin:0;padding-left:20px;font-size:14px;line-height:1.65;color:#3a3a37;">${alert.remediationSteps
           .slice(0, 5)
           .map((s) => `<li style="margin:0 0 6px;">${escapeHtml(s)}</li>`)
           .join("")}</ol>`
      : "";
  const { html, text } = renderEmail({
    preheader: resolved
      ? `The latest run on ${alert.hostname} passed, so the incident is closed.`
      : `${alert.categoryLabel} on ${alert.hostname}, confirmed on two runs.`,
    eyebrow: resolved ? "Resolved" : `${alert.severity} · confirmed on 2 runs`,
    eyebrowColor: color,
    title: resolved ? `Fixed: ${alert.categoryLabel} on ${alert.hostname}` : `${alert.categoryLabel} on ${alert.hostname}`,
    body:
      emailText.p(resolved ? "The latest run passed, so SignalGuard closed this incident." : escapeHtml(alert.executiveImpact)) +
      statRows([
        ["Domain", alert.hostname],
        ["Journey", alert.journeyName],
        ["Problem", alert.categoryLabel],
      ]) +
      steps,
    ctaLabel: resolved ? "View incident" : "Open incident and fix ticket",
    ctaUrl: alert.incidentUrl,
    footer: "You're getting this because email alerts are on for this workspace. Turn them off in Settings.",
  });
  const res = await sendEmail({ to: recipientEmails, subject, html, text });
  return res.ok;
}
