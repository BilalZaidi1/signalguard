import { z } from "zod";

/**
 * Supabase Auth "Send Email" hook: payload parsing, Standard Webhooks signature checks and
 * deciding which emails to send. Rendering and delivery live in the web app.
 */

const userSchema = z
  .object({
    id: z.string(),
    email: z.string().default(""),
    new_email: z.string().optional().nullable(),
  })
  .passthrough();

const emailDataSchema = z
  .object({
    token: z.string().default(""),
    token_hash: z.string().default(""),
    redirect_to: z.string().default(""),
    email_action_type: z.string(),
    site_url: z.string().default(""),
    token_new: z.string().default(""),
    token_hash_new: z.string().default(""),
    old_email: z.string().optional().nullable(),
    provider: z.string().optional().nullable(),
  })
  .passthrough();

export const sendEmailHookPayloadSchema = z.object({ user: userSchema, email_data: emailDataSchema });
export type SendEmailHookPayload = z.infer<typeof sendEmailHookPayloadSchema>;

/** The kinds of auth email SignalGuard renders. */
export type AuthEmailKind =
  | "magic_link"
  | "confirm_signup"
  | "invite"
  | "recovery"
  | "email_change_current"
  | "email_change_new"
  | "reauthentication"
  | "security_notice";

/** Types accepted by supabase.auth.verifyOtp({ token_hash, type }). */
export type VerifyOtpType = "email" | "invite" | "recovery" | "email_change";

export interface PlannedAuthEmail {
  kind: AuthEmailKind;
  to: string;
  /** A one-time code the person can type instead of clicking. */
  code: string | null;
  /** Link to the app's confirm page; null for code-only and notice emails. */
  link: string | null;
  /** For email changes: the address being moved to. For notices: what happened. */
  detail: string | null;
}

const NOTICE_TYPES: Record<string, string> = {
  password_changed_notification: "The password on your SignalGuard account was changed.",
  email_changed_notification: "The email address on your SignalGuard account was changed.",
  phone_changed_notification: "The phone number on your SignalGuard account was changed.",
  identity_linked_notification: "A new sign-in method was connected to your SignalGuard account.",
  identity_unlinked_notification: "A sign-in method was removed from your SignalGuard account.",
  mfa_factor_enrolled_notification: "Two-factor authentication was turned on for your SignalGuard account.",
  mfa_factor_unenrolled_notification: "A two-factor method was removed from your SignalGuard account.",
};

/** Where to send someone after they confirm: the `next` the app asked for, if it's one of ours. */
export function nextFromRedirect(redirectTo: string, isSafe: (next: string | null) => string): string {
  try {
    const url = new URL(redirectTo);
    return isSafe(url.searchParams.get("next"));
  } catch {
    return isSafe(null);
  }
}

function confirmLink(appUrl: string, tokenHash: string, type: VerifyOtpType, next: string): string {
  const base = appUrl.replace(/\/+$/, "");
  const params = new URLSearchParams({ token_hash: tokenHash, type, next });
  return `${base}/auth/confirm?${params.toString()}`;
}

/**
 * Decide which emails one hook call sends. Email changes can need two emails, and their
 * token fields are reversed: token_hash_new goes to the current address, token_hash to the new one.
 */
export function planAuthEmails(
  payload: SendEmailHookPayload,
  options: { appUrl: string; safeNext: (next: string | null) => string }
): PlannedAuthEmail[] {
  const { user, email_data: data } = payload;
  const appUrl = options.appUrl || data.site_url;
  const next = nextFromRedirect(data.redirect_to, options.safeNext);
  const type = data.email_action_type;
  const code = (value: string) => (value ? value : null);

  switch (type) {
    case "magiclink":
    case "email":
      return [{ kind: "magic_link", to: user.email, code: code(data.token), link: confirmLink(appUrl, data.token_hash, "email", next), detail: null }];
    case "signup":
      return [{ kind: "confirm_signup", to: user.email, code: code(data.token), link: confirmLink(appUrl, data.token_hash, "email", next), detail: null }];
    case "invite":
      return [{ kind: "invite", to: user.email, code: null, link: confirmLink(appUrl, data.token_hash, "invite", next), detail: null }];
    case "recovery":
      return [{ kind: "recovery", to: user.email, code: code(data.token), link: confirmLink(appUrl, data.token_hash, "recovery", next), detail: null }];
    case "reauthentication":
      return [{ kind: "reauthentication", to: user.email, code: code(data.token), link: null, detail: null }];
    case "email_change": {
      const newEmail = user.new_email ?? "";
      const emails: PlannedAuthEmail[] = [];
      if (data.token_hash_new && user.email) {
        emails.push({
          kind: "email_change_current",
          to: user.email,
          code: code(data.token),
          link: confirmLink(appUrl, data.token_hash_new, "email_change", next),
          detail: newEmail || null,
        });
      }
      if (data.token_hash && newEmail) {
        emails.push({
          kind: "email_change_new",
          to: newEmail,
          code: code(data.token_new || data.token),
          link: confirmLink(appUrl, data.token_hash, "email_change", next),
          detail: newEmail,
        });
      }
      return emails;
    }
    default:
      return [{ kind: "security_notice", to: user.email, code: null, link: null, detail: NOTICE_TYPES[type] ?? "There was a security-related change to your SignalGuard account." }];
  }
}

/* ── Standard Webhooks (https://www.standardwebhooks.com) ─────────────────────────────── */

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Signs `${id}.${timestamp}.${body}` the way Standard Webhooks does. Exported for tests. */
export async function signStandardWebhook(secret: string, id: string, timestamp: string, body: string): Promise<string> {
  const key = base64ToBytes(secret.replace(/^v1,/, "").replace(/^whsec_/, ""));
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
  return `v1,${bytesToBase64(new Uint8Array(mac))}`;
}

/**
 * Checks a Standard Webhooks request: the timestamp is within the tolerance and one of the
 * space-separated `v1,` signatures matches. The secret may be given as `v1,whsec_…` or `whsec_…`.
 */
export async function verifyStandardWebhook(input: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  body: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): Promise<boolean> {
  const { id, timestamp, signature } = input;
  if (!input.secret || !id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > (input.toleranceSeconds ?? 300)) return false;
  let expected: string;
  try {
    expected = await signStandardWebhook(input.secret, id, timestamp, input.body);
  } catch {
    return false;
  }
  return signature
    .split(" ")
    .map((s) => s.trim())
    .filter((s) => s.startsWith("v1,"))
    .some((s) => constantTimeEqual(s, expected));
}
