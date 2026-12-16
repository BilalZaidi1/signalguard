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
      <div className="rounded-[22px] bg-surface p-6 text-center">
        <p className="text-[15px] font-semibold text-ink-primary">Check your inbox</p>
        <p className="mt-2 text-[13px] text-ink-secondary">
          We sent a sign-in link to <span className="font-medium text-ink-primary">{email}</span>.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-[22px] bg-surface p-6">
      <button
        type="button"
        onClick={signInWithGoogle}
        className="flex w-full items-center justify-center rounded-full border border-border-hairline bg-surface px-4 py-3 text-[15px] font-medium text-ink-primary hover:bg-subtle"
      >
        Continue with Google
      </button>
      <div className="my-5 flex items-center gap-3 text-[13px] text-ink-tertiary">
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
          className="w-full rounded-full border border-border-hairline bg-surface px-4 py-3 text-[15px] outline-none focus:border-forest focus:ring-4 focus:ring-forest/10"
        />
        <button
          type="submit"
          disabled={state === "sending"}
          className="w-full rounded-full bg-forest px-4 py-3 text-[15px] font-medium text-white hover:bg-forest-deep disabled:opacity-60"
        >
          {state === "sending" ? "Sending…" : "Email me a sign-in link"}
        </button>
        {state === "error" && <p className="text-[13px] text-status-critical">{message}</p>}
      </form>
      <p className="mt-5 text-center text-[12px] leading-relaxed text-ink-tertiary">
        By continuing you agree to the <a href="/terms" className="underline hover:text-ink-primary">Terms of Service</a> and{" "}
        <a href="/privacy" className="underline hover:text-ink-primary">Privacy Policy</a>.
      </p>
    </div>
  );
}
