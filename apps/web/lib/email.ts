/**
 * Transactional email through Resend, with one branded layout for every SignalGuard email.
 * The sender comes from EMAIL_FROM so it can use whichever domain is verified in Resend
 * (for example "SignalGuard <alerts@yourdomain.com>").
 */

const DEFAULT_FROM = "SignalGuard <alerts@signalguard.dev>";
const FONT = "Urbanist,'Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "'JetBrains Mono',SFMono-Regular,Menlo,Consolas,monospace";

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export function emailSender(): string {
  return process.env.EMAIL_FROM?.trim() || DEFAULT_FROM;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "https://signalguard.dev").replace(/\/+$/, "");
}

/** A readable plain-text version of an email's HTML, for clients that don't show HTML. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|head|title)[\s\S]*?<\/\1>/gi, "")
    .replace(/<div[^>]*display:none[^>]*>[\s\S]*?<\/div>/gi, "")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
      const text = label.replace(/<[^>]+>/g, "").trim();
      const url = href.replace(/&amp;/g, "&");
      return text && text !== url ? `${text} (${url})` : url;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h1|h2|h3|tr|li|div)>/gi, "\n")
    .replace(/<td[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#?\w+;/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function sendEmail(input: {
  to: string[];
  subject: string;
  html: string;
  text?: string;
  /** Resend drops a repeat send with the same key for 24 hours (for retried webhooks). */
  idempotencyKey?: string;
  timeoutMs?: number;
}): Promise<{ ok: boolean; error?: string; retryable?: boolean }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: "Email delivery isn't configured (RESEND_API_KEY is missing)." };
  if (input.to.length === 0) return { ok: false, error: "No recipients." };
  try {
    const api = (process.env.RESEND_API_BASE_URL ?? "https://api.resend.com").replace(/\/+$/, "");
    const res = await fetch(`${api}/emails`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey.slice(0, 256) } : {}),
      },
      body: JSON.stringify({
        from: emailSender(),
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text ?? htmlToText(input.html),
        ...(process.env.NEXT_PUBLIC_SUPPORT_EMAIL ? { reply_to: process.env.NEXT_PUBLIC_SUPPORT_EMAIL } : {}),
      }),
      signal: AbortSignal.timeout(input.timeoutMs ?? 8_000),
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return { ok: false, error: body?.message ?? `Resend returned HTTP ${res.status}.`, retryable: res.status === 429 || res.status >= 500 };
  } catch {
    return { ok: false, error: "Couldn't reach the email service.", retryable: true };
  }
}

/* ── Building blocks for email bodies ───────────────────────────────────────────────── */

export const emailText = {
  p: (html: string) => `<p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.6;color:#3a3a37;">${html}</p>`,
  muted: (html: string) => `<p style="margin:0 0 14px;font-family:${FONT};font-size:13px;line-height:1.6;color:#8d8c86;">${html}</p>`,
};

/** A one-time code in a large, easy-to-copy box. */
export function codeBlock(code: string, label = "Or enter this code"): string {
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0;">
    <tr><td style="font-family:${FONT};font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#8d8c86;padding:0 0 8px;">${escapeHtml(label)}</td></tr>
    <tr><td style="background:#f4f4f1;border-radius:16px;padding:18px 20px;text-align:center;font-family:${MONO};font-size:30px;font-weight:600;letter-spacing:0.32em;color:#171717;">${escapeHtml(code)}</td></tr>
  </table>`;
}

/** Key/value rows, used by the digest and alerts. */
export function statRows(rows: [label: string, value: string | number][]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:4px 0 0;">${rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:11px 0;border-bottom:1px solid #e6e5e0;font-family:${FONT};font-size:14px;color:#5f5f5b;">${escapeHtml(label)}</td><td style="padding:11px 0;border-bottom:1px solid #e6e5e0;text-align:right;font-family:${FONT};font-size:15px;font-weight:700;color:#171717;">${escapeHtml(String(value))}</td></tr>`
    )
    .join("")}</table>`;
}

function button(label: string, url: string): string {
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 0;">
    <tr><td style="border-radius:999px;background:#3d6b51;">
      <a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:999px;">${escapeHtml(label)}</a>
    </td></tr>
  </table>`;
}

export interface EmailLayout {
  /** Shown as the inbox preview line. */
  preheader?: string;
  eyebrow: string;
  /** Colour of the eyebrow text on its white pill. */
  eyebrowColor: string;
  title: string;
  /** Body HTML. Escape anything that came from a user. */
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  /** A one-time code shown after the button. */
  code?: string | null;
  /** Show the raw link under the button for clients that block buttons. */
  linkFallback?: boolean;
  /** One plain-text line above the brand footer: why they got this email. */
  footer?: string;
  /** An agency logo shown in the title band. Pass only URLs from safeBrandLogoUrl(). */
  logo?: { url: string; alt: string } | null;
}

/** The branded SignalGuard email: logo row, green title band, white body, footer. */
export function renderEmail(input: EmailLayout): { html: string; text: string } {
  const app = appUrl();
  const preheader = input.preheader ?? input.title;
  const logo = input.logo
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;"><tr><td style="background:#ffffff;border-radius:12px;padding:8px 12px;"><img src="${escapeHtml(input.logo.url)}" alt="${escapeHtml(input.logo.alt)}" height="28" style="display:block;max-height:28px;max-width:180px;border:0;" /></td></tr></table>`
    : "";
  const cta = input.ctaLabel && input.ctaUrl ? button(input.ctaLabel, input.ctaUrl) : "";
  const code = input.code ? codeBlock(input.code, cta ? "Or enter this code" : "Your code") : "";
  const fallback =
    input.linkFallback && input.ctaUrl
      ? `<p style="margin:22px 0 0;font-family:${FONT};font-size:12px;line-height:1.6;color:#8d8c86;">Button not working? Paste this link into your browser:<br /><a href="${escapeHtml(input.ctaUrl)}" style="color:#3d6b51;word-break:break-all;">${escapeHtml(input.ctaUrl)}</a></p>`
      : "";
  const footer = input.footer ? `${escapeHtml(input.footer)}<br /><br />` : "";

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>${escapeHtml(input.title)}</title>
<style>
  @media (max-width: 620px) {
    .sg-pad { padding-left: 22px !important; padding-right: 22px !important; }
    .sg-title { font-size: 24px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:#f3f2ee;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}${"&#8199;&#65279;&#847;".repeat(30)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f2ee;">
  <tr><td align="center" style="padding:32px 12px 40px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
      <tr><td style="padding:0 6px 18px;">
        <a href="${app}" style="text-decoration:none;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="vertical-align:middle;"><img src="${app}/email/signalguard-mark.png" width="34" height="34" alt="" style="display:block;border:0;" /></td>
            <td style="vertical-align:middle;padding-left:10px;font-family:${FONT};font-size:18px;font-weight:600;letter-spacing:-0.01em;color:#171717;">SignalGuard</td>
          </tr></table>
        </a>
      </td></tr>
      <tr><td style="background:#ffffff;border-radius:24px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr><td class="sg-pad" style="background:#3d6b51;border-radius:24px 24px 0 0;padding:30px 36px 32px;">
            ${logo}<span style="display:inline-block;background:#ffffff;border-radius:999px;padding:7px 12px;font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;line-height:1;color:${input.eyebrowColor};">${escapeHtml(input.eyebrow)}</span>
            <h1 class="sg-title" style="margin:16px 0 0;font-family:${FONT};font-size:28px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#ffffff;">${escapeHtml(input.title)}</h1>
          </td></tr>
          <tr><td class="sg-pad" style="padding:30px 36px 34px;font-family:${FONT};font-size:15px;line-height:1.6;color:#3a3a37;">
            ${input.body}${cta}${code}${fallback}
          </td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:22px 10px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:#8d8c86;">
        ${footer}<a href="${app}" style="color:#5f5f5b;text-decoration:none;font-weight:600;">SignalGuard</a> · Conversion and consent monitoring · <a href="${app}/privacy" style="color:#8d8c86;">Privacy</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const text = [
    input.title,
    htmlToText(input.body),
    input.ctaLabel && input.ctaUrl ? `${input.ctaLabel}: ${input.ctaUrl}` : "",
    input.code ? `${cta ? "Or enter this code" : "Your code"}: ${input.code}` : "",
    input.footer ?? "",
    `SignalGuard · ${app}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { html, text };
}

/** Back-compatible wrapper used by alerts, the digest and invites. */
export function emailShell(input: EmailLayout & { ctaLabel: string; ctaUrl: string }): string {
  return renderEmail(input).html;
}
