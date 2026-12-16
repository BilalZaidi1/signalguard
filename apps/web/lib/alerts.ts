import { emailShell, escapeHtml, sendEmail } from "./email";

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
  const color = alert.type === "resolved" ? "#3d6b51" : alert.severity === "critical" ? "#e5484d" : "#b58f00";
  const steps =
    alert.type === "opened" && alert.remediationSteps.length > 0
      ? `<ol style="padding-left:20px;font-size:14px;color:#5f5f5b;line-height:1.6;">${alert.remediationSteps
          .slice(0, 5)
          .map((s) => `<li>${escapeHtml(s)}</li>`)
          .join("")}</ol>`
      : "";
  const html = emailShell({
    eyebrow: alert.type === "resolved" ? "Incident resolved" : `${alert.severity} · confirmed across 2 runs`,
    eyebrowColor: color,
    title: alert.hostname,
    body: `<div style="font-size:14px;color:#5f5f5b;margin-bottom:14px;">Journey: ${escapeHtml(alert.journeyName)} · ${escapeHtml(alert.categoryLabel)}</div>
      <p style="font-size:15px;line-height:1.55;margin:0 0 10px;">${escapeHtml(alert.executiveImpact)}</p>${steps}`,
    ctaLabel: alert.type === "resolved" ? "View incident" : "Open trace & copy developer ticket",
    ctaUrl: alert.incidentUrl,
  });
  const res = await sendEmail({ to: recipientEmails, subject, html });
  return res.ok;
}
