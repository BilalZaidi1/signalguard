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
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || recipientEmails.length === 0) return false;

  const subject =
    alert.type === "resolved"
      ? `[SignalGuard RESOLVED] ${alert.hostname}: ${alert.categoryLabel}`
      : `[SignalGuard ${alert.severity.toUpperCase()}] ${alert.hostname}: ${alert.categoryLabel}`;

  const badgeColor =
    alert.type === "resolved"
      ? "#059669"
      : alert.severity === "critical"
        ? "#DC2626"
        : "#D97706";

  const html = `
    <div style="font-family:Inter,system-ui,sans-serif;background:#FAFAFA;padding:28px;color:#09090B;">
      <div style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #E4E4E7;border-radius:10px;padding:24px;">
        <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${badgeColor};">
          ${alert.type === "resolved" ? "INCIDENT RESOLVED" : `${alert.severity.toUpperCase()} · VERIFIED ACROSS 2 RUNS`}
        </div>
        <h2 style="margin:8px 0 4px;font-size:20px;">${alert.hostname}</h2>
        <div style="font-size:13px;color:#52525B;margin-bottom:16px;">Journey: ${alert.journeyName}</div>
        <p style="font-size:14px;line-height:1.5;margin:0 0 16px;">${alert.executiveImpact}</p>
        ${
          alert.type === "opened" && alert.remediationSteps.length > 0
            ? `<ol style="padding-left:20px;font-size:13px;color:#52525B;line-height:1.6;">
                ${alert.remediationSteps.map((s) => `<li>${s}</li>`).join("")}
               </ol>`
            : ""
        }
        <a href="${alert.incidentUrl}" style="display:inline-block;margin-top:16px;background:#09090B;color:#FFFFFF;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:13px;font-weight:500;">
          ${alert.type === "resolved" ? "View Recovery Run" : "Open Trace & Copy Developer Ticket →"}
        </a>
      </div>
    </div>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from: "SignalGuard Alerts <alerts@signalguard.dev>",
      to: recipientEmails,
      subject,
      html,
    }),
  });

  return res.ok;
}
