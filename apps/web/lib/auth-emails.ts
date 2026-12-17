import type { PlannedAuthEmail } from "@signalguard/core";
import { emailText, escapeHtml, renderEmail } from "@/lib/email";

/** How long sign-in links and codes last. Keep in step with Supabase Auth's email OTP expiry. */
export const AUTH_LINK_TTL_MINUTES = Number(process.env.AUTH_EMAIL_LINK_TTL_MINUTES ?? 60) || 60;

function ttl(): string {
  const m = AUTH_LINK_TTL_MINUTES;
  if (m % 60 === 0) return m === 60 ? "1 hour" : `${m / 60} hours`;
  return `${m} minutes`;
}

const IGNORE = "If you didn't ask for this, you can ignore this email. Nobody can get into your account without it.";

/** Subject, HTML and text for one Supabase Auth email, in the SignalGuard layout. */
export function renderAuthEmail(email: PlannedAuthEmail): { to: string; subject: string; html: string; text: string } {
  const to = escapeHtml(email.to);
  const once = `The link${email.code ? " and code" : ""} work${email.code ? "" : "s"} once and expire${email.code ? "" : "s"} in ${ttl()}.`;

  switch (email.kind) {
    case "magic_link": {
      const out = renderEmail({
        preheader: `Your sign-in link for SignalGuard. ${once}`,
        eyebrow: "Sign in",
        eyebrowColor: "#3d6b51",
        title: "Sign in to SignalGuard",
        body: emailText.p(`Use the button below to sign in as <strong>${to}</strong>.`),
        ctaLabel: "Sign in to SignalGuard",
        ctaUrl: email.link ?? undefined,
        code: email.code,
        linkFallback: true,
        footer: `${once} ${IGNORE}`,
      });
      return { to: email.to, subject: "Your SignalGuard sign-in link", ...out };
    }
    case "confirm_signup": {
      const out = renderEmail({
        preheader: `Confirm your email to finish setting up SignalGuard. ${once}`,
        eyebrow: "Welcome",
        eyebrowColor: "#3d6b51",
        title: "Confirm your email",
        body:
          emailText.p(`Confirm <strong>${to}</strong> to finish creating your SignalGuard account.`) +
          emailText.p("Next, add a store and see which pixels fire before anyone accepts cookies."),
        ctaLabel: "Confirm email",
        ctaUrl: email.link ?? undefined,
        code: email.code,
        linkFallback: true,
        footer: `${once} If you didn't sign up for SignalGuard, you can ignore this email.`,
      });
      return { to: email.to, subject: "Confirm your email for SignalGuard", ...out };
    }
    case "invite": {
      const out = renderEmail({
        preheader: "You've been invited to SignalGuard.",
        eyebrow: "Invitation",
        eyebrowColor: "#3d6b51",
        title: "You're invited to SignalGuard",
        body: emailText.p(`Accept the invite to create your account as <strong>${to}</strong>.`),
        ctaLabel: "Accept invite",
        ctaUrl: email.link ?? undefined,
        linkFallback: true,
        footer: `The link works once and expires in ${ttl()}. If you weren't expecting it, you can ignore this email.`,
      });
      return { to: email.to, subject: "You're invited to SignalGuard", ...out };
    }
    case "recovery": {
      const out = renderEmail({
        preheader: `Get back into SignalGuard. ${once}`,
        eyebrow: "Account access",
        eyebrowColor: "#3d6b51",
        title: "Get back into your account",
        body: emailText.p(`Use the button below to sign in as <strong>${to}</strong>.`),
        ctaLabel: "Sign in to SignalGuard",
        ctaUrl: email.link ?? undefined,
        code: email.code,
        linkFallback: true,
        footer: `${once} ${IGNORE}`,
      });
      return { to: email.to, subject: "Get back into SignalGuard", ...out };
    }
    case "email_change_current":
    case "email_change_new": {
      const newEmail = escapeHtml(email.detail ?? email.to);
      const current = email.kind === "email_change_current";
      const out = renderEmail({
        preheader: "Confirm the change to your SignalGuard email address.",
        eyebrow: "Email change",
        eyebrowColor: "#b88a00",
        title: "Confirm your new email address",
        body: current
          ? emailText.p(`Someone asked to change the email on your SignalGuard account from <strong>${to}</strong> to <strong>${newEmail}</strong>. Confirm it was you.`)
          : emailText.p(`Confirm <strong>${newEmail}</strong> as the new email address for your SignalGuard account.`),
        ctaLabel: "Confirm the change",
        ctaUrl: email.link ?? undefined,
        code: email.code,
        linkFallback: true,
        footer: `${once} If you didn't ask for this change, ignore this email and your address stays the same.`,
      });
      return { to: email.to, subject: "Confirm your new SignalGuard email address", ...out };
    }
    case "reauthentication": {
      const out = renderEmail({
        preheader: "Your SignalGuard verification code.",
        eyebrow: "Verification",
        eyebrowColor: "#3d6b51",
        title: "Your verification code",
        body: emailText.p("Enter this code in SignalGuard to confirm it's you."),
        code: email.code,
        footer: `The code works once and expires in ${ttl()}. ${IGNORE}`,
      });
      return { to: email.to, subject: "Your SignalGuard verification code", ...out };
    }
    case "security_notice": {
      const support = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
      const out = renderEmail({
        preheader: email.detail ?? "A security change on your SignalGuard account.",
        eyebrow: "Security notice",
        eyebrowColor: "#b88a00",
        title: "A change to your account",
        body:
          emailText.p(escapeHtml(email.detail ?? "There was a security-related change to your SignalGuard account.")) +
          emailText.p(
            support
              ? `If this wasn't you, contact <a href="mailto:${escapeHtml(support)}" style="color:#3d6b51;">${escapeHtml(support)}</a> straight away.`
              : "If this wasn't you, reply to this email straight away."
          ),
        footer: `Sent to ${email.to} about your SignalGuard account.`,
      });
      return { to: email.to, subject: "Security notice for your SignalGuard account", ...out };
    }
  }
}
