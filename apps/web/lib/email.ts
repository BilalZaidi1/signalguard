/**
 * Transactional email through Resend. The sender comes from EMAIL_FROM so it can use
 * whichever domain is verified in Resend (e.g. "SignalGuard <alerts@yourdomain.com>").
 */

const DEFAULT_FROM = "SignalGuard <alerts@signalguard.dev>";

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export function emailSender(): string {
  return process.env.EMAIL_FROM?.trim() || DEFAULT_FROM;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function sendEmail(input: { to: string[]; subject: string; html: string }): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: "Email delivery isn't configured (RESEND_API_KEY is missing)." };
  if (input.to.length === 0) return { ok: false, error: "No recipients." };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ from: emailSender(), to: input.to, subject: input.subject, html: input.html }),
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return { ok: false, error: body?.message ?? `Resend returned HTTP ${res.status}.` };
  } catch {
    return { ok: false, error: "Couldn't reach the email service." };
  }
}

/** Shared branded shell for every SignalGuard email. */
export function emailShell(input: {
  eyebrow: string;
  eyebrowColor: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  footer?: string;
  /** An agency logo shown above the eyebrow. Pass only URLs from safeBrandLogoUrl(). */
  logo?: { url: string; alt: string } | null;
}): string {
  const logo = input.logo
    ? `<img src="${escapeHtml(input.logo.url)}" alt="${escapeHtml(input.logo.alt)}" style="display:block;max-height:36px;max-width:180px;margin:0 0 18px;" />`
    : "";
  return `
  <div style="font-family:Urbanist,Inter,system-ui,sans-serif;background:#f3f2ee;padding:28px;color:#171717;">
    <div style="max-width:580px;margin:0 auto;background:#ffffff;border-radius:22px;padding:28px;">
      ${logo}<div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${input.eyebrowColor};">${escapeHtml(input.eyebrow)}</div>
      <h2 style="margin:8px 0 6px;font-size:22px;">${escapeHtml(input.title)}</h2>
      ${input.body}
      <a href="${escapeHtml(input.ctaUrl)}" style="display:inline-block;margin-top:18px;background:#3d6b51;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:999px;font-size:14px;font-weight:600;">${escapeHtml(input.ctaLabel)}</a>
      <p style="margin-top:26px;font-size:12px;color:#8d8c86;">${escapeHtml(input.footer ?? "24/7 Conversion & Consent Monitoring by SignalGuard")}</p>
    </div>
  </div>`;
}
