"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser";

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  const redirectTo = () =>
    `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function sendMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const { error } = await createSupabaseBrowserClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo() },
    });
    if (error) {
      setState("error");
      setMessage(error.message);
    } else {
      setState("sent");
    }
  }

  async function signInWithGoogle() {
    const { error } = await createSupabaseBrowserClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo() },
    });
    if (error) {
      setState("error");
      setMessage(error.message);
    }
  }

  if (state === "sent") {
    return (
      <div className="rounded-[8px] border border-border-hairline bg-surface p-6 text-center">
        <p className="text-[15px] font-semibold text-ink-primary">Check your inbox</p>
        <p className="mt-2 text-[13px] text-ink-secondary">
          We sent a sign-in link to <span className="font-medium text-ink-primary">{email}</span>.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-[8px] border border-border-hairline bg-surface p-6">
      <button
        type="button"
        onClick={signInWithGoogle}
        className="flex w-full items-center justify-center rounded-[6px] border border-border-strong bg-surface px-4 py-2.5 text-[14px] font-medium text-ink-primary hover:bg-subtle"
      >
        Continue with Google
      </button>
      <div className="my-5 flex items-center gap-3 text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
        <span className="h-px flex-1 bg-border-hairline" />
        or
        <span className="h-px flex-1 bg-border-hairline" />
      </div>
      <form onSubmit={sendMagicLink} className="space-y-3">
        <label className="block text-[13px] font-medium text-ink-primary" htmlFor="email">
          Work email
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@agency.com"
          className="w-full rounded-[6px] border border-border-strong bg-surface px-3 py-2.5 text-[14px] outline-none focus:border-ink-primary"
        />
        <button
          type="submit"
          disabled={state === "sending"}
          className="w-full rounded-[6px] bg-ink-primary px-4 py-2.5 text-[14px] font-medium text-canvas disabled:opacity-60"
        >
          {state === "sending" ? "Sending…" : "Email me a sign-in link"}
        </button>
        {state === "error" && <p className="text-[13px] text-status-critical">{message}</p>}
      </form>
    </div>
  );
}
