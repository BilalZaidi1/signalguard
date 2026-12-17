"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser";

const RESEND_SECONDS = 60;

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const inputClass =
  "w-full rounded-full border border-border-hairline bg-surface px-4 py-3 text-[15px] outline-none focus:border-forest focus:ring-4 focus:ring-forest/10";
const primary =
  "w-full rounded-full bg-forest px-4 py-3 text-[15px] font-medium text-white hover:bg-forest-deep disabled:opacity-60";

export function LoginForm({
  next,
  googleEnabled = true,
  codeEntry = true,
}: {
  next: string;
  googleEnabled?: boolean;
  /** Only when SignalGuard sends the sign-in email itself: Supabase's default email has no code. */
  codeEntry?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  /** Sends the sign-in email. Returns an error message, or null when sent. */
  async function requestLink(): Promise<string | null> {
    const { error } = await createSupabaseBrowserClient().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo() },
    });
    if (error) {
      return error.status === 429 ? "Too many sign-in emails were sent. Wait a minute and try again." : error.message;
    }
    setCooldown(RESEND_SECONDS);
    return null;
  }

  async function sendMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const failure = await requestLink();
    if (failure) {
      setMessage(failure);
      setState("error");
    } else {
      setState("sent");
    }
  }

  async function resend() {
    setCodeError("");
    const failure = await requestLink();
    if (failure) setCodeError(failure);
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setVerifying(true);
    setCodeError("");
    const { error } = await createSupabaseBrowserClient().auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });
    if (error) {
      setVerifying(false);
      setCodeError("That code is wrong or has expired. Check the latest email, or send a new one.");
      return;
    }
    window.location.assign(next);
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
      <div className="rounded-[22px] bg-surface p-6">
        <p className="text-[15px] font-semibold text-ink-primary">Check your inbox</p>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-secondary">
          We sent a sign-in link to <span className="font-medium text-ink-primary">{email.trim()}</span>.{" "}
          {codeEntry ? "Open it on this device, or type the code from the email." : "Open it on this device to sign in."}
        </p>
        {codeEntry && (
        <form onSubmit={verifyCode} className="mt-5 space-y-3">
          <label className="block text-[13px] font-medium text-ink-primary" htmlFor="otp">
            Code from the email
          </label>
          <input
            id="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,10}"
            maxLength={10}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="Enter code"
            className={`${inputClass} text-center font-mono text-[20px] tracking-[0.3em] placeholder:font-sans placeholder:text-[15px] placeholder:tracking-normal`}
          />
          <button type="submit" disabled={verifying || code.length < 6} className={primary}>
            {verifying ? "Checking…" : "Sign in with code"}
          </button>
          {codeError && <p className="text-[13px] text-status-critical">{codeError}</p>}
        </form>
        )}
        {!codeEntry && codeError && <p className="mt-3 text-[13px] text-status-critical">{codeError}</p>}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <button
            type="button"
            onClick={() => {
              setState("idle");
              setCode("");
              setCodeError("");
            }}
            className="font-medium text-ink-secondary underline-offset-4 hover:text-ink-primary hover:underline"
          >
            Use a different email
          </button>
          <button
            type="button"
            onClick={resend}
            disabled={cooldown > 0}
            className="font-medium text-forest underline-offset-4 hover:underline disabled:text-ink-tertiary disabled:no-underline"
          >
            {cooldown > 0 ? `Send a new email in ${cooldown}s` : "Send a new email"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-[22px] bg-surface p-6">
      {googleEnabled && (
        <>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="flex w-full items-center justify-center gap-3 rounded-full border border-border-hairline bg-surface px-4 py-3 text-[15px] font-medium text-ink-primary hover:bg-subtle"
          >
            <GoogleMark />
            Continue with Google
          </button>
          <div className="my-5 flex items-center gap-3 text-[13px] text-ink-tertiary">
            <span className="h-px flex-1 bg-border-hairline" />
            or
            <span className="h-px flex-1 bg-border-hairline" />
          </div>
        </>
      )}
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
          className={inputClass}
        />
        <button type="submit" disabled={state === "sending"} className={primary}>
          {state === "sending" ? "Sending…" : "Email me a sign-in link"}
        </button>
        {state === "error" && <p className="text-[13px] text-status-critical">{message}</p>}
      </form>
      <p className="mt-4 text-center text-[12px] text-ink-tertiary">New to SignalGuard? The same email creates your account.</p>
      <p className="mt-3 text-center text-[12px] leading-relaxed text-ink-tertiary">
        By continuing you agree to the <a href="/terms" className="underline hover:text-ink-primary">Terms of Service</a> and{" "}
        <a href="/privacy" className="underline hover:text-ink-primary">Privacy Policy</a>.
      </p>
    </div>
  );
}
