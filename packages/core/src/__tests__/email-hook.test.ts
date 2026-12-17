import { describe, expect, it } from "vitest";
import {
  nextFromRedirect,
  planAuthEmails,
  sendEmailHookPayloadSchema,
  signStandardWebhook,
  verifyStandardWebhook,
} from "../auth/email-hook.ts";

const safeNext = (next: string | null) => (next && next.startsWith("/dashboard") ? next : next && next.startsWith("/invite/") ? next : "/dashboard");
const APP = "https://app.example.com";

function payload(type: string, extra: Record<string, unknown> = {}, user: Record<string, unknown> = {}) {
  return sendEmailHookPayloadSchema.parse({
    user: { id: "u1", email: "maya@agency.com", ...user },
    email_data: {
      token: "123456",
      token_hash: "hash-a",
      redirect_to: "https://app.example.com/auth/callback?next=%2Finvite%2Fabcdefghijklmnopqrstuvwxyz",
      email_action_type: type,
      site_url: APP,
      token_new: "",
      token_hash_new: "",
      ...extra,
    },
  });
}

describe("planAuthEmails", () => {
  it("sends a magic link to the confirm page, keeping a safe next path", () => {
    const email = planAuthEmails(payload("magiclink"), { appUrl: APP, safeNext })[0]!;
    expect(email.kind).toBe("magic_link");
    expect(email.to).toBe("maya@agency.com");
    expect(email.code).toBe("123456");
    const url = new URL(email.link!);
    expect(url.origin + url.pathname).toBe("https://app.example.com/auth/confirm");
    expect(url.searchParams.get("token_hash")).toBe("hash-a");
    expect(url.searchParams.get("type")).toBe("email");
    expect(url.searchParams.get("next")).toBe("/invite/abcdefghijklmnopqrstuvwxyz");
  });

  it("treats signup as an email confirmation", () => {
    const email = planAuthEmails(payload("signup"), { appUrl: APP, safeNext })[0]!;
    expect(email.kind).toBe("confirm_signup");
    expect(new URL(email.link!).searchParams.get("type")).toBe("email");
  });

  it("drops a next path that points off the app", () => {
    expect(nextFromRedirect("https://app.example.com/auth/callback?next=https%3A%2F%2Fevil.com", safeNext)).toBe("/dashboard");
    expect(nextFromRedirect("not a url", safeNext)).toBe("/dashboard");
  });

  it("sends two emails for a secure email change, with the reversed hash fields", () => {
    const emails = planAuthEmails(
      payload("email_change", { token_new: "654321", token_hash_new: "hash-current" }, { new_email: "maya@new.com" }),
      { appUrl: APP, safeNext }
    );
    expect(emails.map((e) => [e.kind, e.to])).toEqual([
      ["email_change_current", "maya@agency.com"],
      ["email_change_new", "maya@new.com"],
    ]);
    expect(new URL(emails[0]!.link!).searchParams.get("token_hash")).toBe("hash-current");
    expect(emails[0]!.code).toBe("123456");
    expect(new URL(emails[1]!.link!).searchParams.get("token_hash")).toBe("hash-a");
    expect(emails[1]!.code).toBe("654321");
  });

  it("sends one email to the new address when secure email change is off", () => {
    const emails = planAuthEmails(payload("email_change", {}, { new_email: "maya@new.com" }), { appUrl: APP, safeNext });
    expect(emails).toHaveLength(1);
    expect(emails[0]!.to).toBe("maya@new.com");
  });

  it("sends codes without links for reauthentication and notices for anything else", () => {
    const reauth = planAuthEmails(payload("reauthentication"), { appUrl: APP, safeNext })[0]!;
    expect(reauth.link).toBeNull();
    expect(reauth.code).toBe("123456");
    const notice = planAuthEmails(payload("identity_linked_notification"), { appUrl: APP, safeNext })[0]!;
    expect(notice.kind).toBe("security_notice");
    expect(notice.detail).toContain("sign-in method was connected");
  });
});

describe("Standard Webhooks signatures", () => {
  const secret = "v1,whsec_" + Buffer.from("0123456789abcdef0123456789abcdef").toString("base64");
  const body = JSON.stringify({ hello: "world" });

  it("accepts a valid signature and rejects tampering, old timestamps and missing headers", async () => {
    const now = 1_800_000_000;
    const sig = await signStandardWebhook(secret, "msg_1", String(now), body);
    expect(await verifyStandardWebhook({ secret, id: "msg_1", timestamp: String(now), signature: sig, body, nowSeconds: now })).toBe(true);
    expect(await verifyStandardWebhook({ secret, id: "msg_1", timestamp: String(now), signature: `v1,bogus ${sig}`, body, nowSeconds: now })).toBe(true);
    expect(await verifyStandardWebhook({ secret, id: "msg_1", timestamp: String(now), signature: sig, body: body + " ", nowSeconds: now })).toBe(false);
    expect(await verifyStandardWebhook({ secret, id: "msg_2", timestamp: String(now), signature: sig, body, nowSeconds: now })).toBe(false);
    expect(await verifyStandardWebhook({ secret, id: "msg_1", timestamp: String(now), signature: sig, body, nowSeconds: now + 301 })).toBe(false);
    expect(await verifyStandardWebhook({ secret, id: null, timestamp: String(now), signature: sig, body, nowSeconds: now })).toBe(false);
    expect(await verifyStandardWebhook({ secret: "", id: "msg_1", timestamp: String(now), signature: sig, body, nowSeconds: now })).toBe(false);
  });

  it("accepts the secret with or without the v1, prefix", async () => {
    const now = 1_800_000_000;
    const sig = await signStandardWebhook(secret, "msg_1", String(now), body);
    const bare = secret.replace(/^v1,/, "");
    expect(await verifyStandardWebhook({ secret: bare, id: "msg_1", timestamp: String(now), signature: sig, body, nowSeconds: now })).toBe(true);
  });
});
