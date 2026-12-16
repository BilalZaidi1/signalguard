"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";

export function StatusPasscodeGate({
  workspaceSlug,
  clientSlug,
  agencyName,
  brandLogoUrl,
}: {
  workspaceSlug: string;
  clientSlug: string;
  agencyName: string;
  brandLogoUrl: string | null;
}) {
  const router = useRouter();
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  async function submitCode(code: string) {
    setSubmitting(true);
    setError(null);
    const res = await fetch(`/api/v1/status/${workspaceSlug}/${clientSlug}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode: code }),
    });

    if (res.ok) {
      router.refresh();
      return;
    }

    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    setError(body?.error?.message || "Incorrect passcode.");
    setSubmitting(false);
    setDigits(["", "", "", "", "", ""]);
    refs.current[0]?.focus();
  }

  function handleChange(index: number, value: string) {
    const clean = value.replace(/[^a-zA-Z0-9]/g, "").slice(-1);
    const next = [...digits];
    next[index] = clean;
    setDigits(next);

    if (clean && index < 5) {
      refs.current[index + 1]?.focus();
    }
    const joined = next.join("");
    if (joined.length === 6) {
      void submitCode(joined);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-md rounded-[22px] border border-border-hairline bg-surface p-8 text-center">
        {brandLogoUrl ? (
          <img src={brandLogoUrl} alt={agencyName} className="mx-auto mb-5 max-h-10 object-contain" />
        ) : (
          <div className="mb-4 text-[15px] font-semibold text-ink-primary">{agencyName}</div>
        )}

        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-[18px] border border-border-hairline bg-subtle text-ink-secondary">
          <Lock className="h-4 w-4" />
        </div>
        <h1 className="text-[18px] font-semibold text-ink-primary">Protected Client Status Page</h1>
        <p className="mt-1.5 text-[13px] text-ink-secondary">
          Enter the 6-character passcode provided by {agencyName}.
        </p>

        <div className="mt-6 flex justify-center gap-2">
          {digits.map((d, idx) => (
            <input
              key={idx}
              ref={(el) => {
                refs.current[idx] = el;
              }}
              type="text"
              inputMode="text"
              maxLength={1}
              value={d}
              disabled={submitting}
              aria-label={`Passcode character ${idx + 1}`}
              onChange={(e) => handleChange(idx, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !digits[idx] && idx > 0) {
                  refs.current[idx - 1]?.focus();
                }
              }}
              className="h-12 w-11 rounded-[14px] border border-border-strong bg-canvas text-center font-mono text-[18px] font-semibold text-ink-primary uppercase focus:border-ink-primary focus:ring-2 focus:ring-ink-primary focus:outline-none"
            />
          ))}
        </div>

        {error && <p className="mt-4 text-[13px] text-status-critical">{error}</p>}
      </div>
    </main>
  );
}
