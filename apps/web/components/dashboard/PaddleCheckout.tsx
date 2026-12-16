"use client";

import { useEffect, useState } from "react";
import { primaryButton } from "./ui";

declare global {
  interface Window {
    Paddle?: {
      Environment: { set: (env: string) => void };
      Initialize: (opts: { token: string }) => void;
      Checkout: { open: (opts: Record<string, unknown>) => void };
    };
  }
}

let loading: Promise<void> | null = null;

function loadPaddle(): Promise<void> {
  if (window.Paddle) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    s.async = true;
    s.onload = () => {
      const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
      if (!window.Paddle || !token) return reject(new Error("Paddle is not configured"));
      if (process.env.NEXT_PUBLIC_PADDLE_ENV === "sandbox") window.Paddle.Environment.set("sandbox");
      window.Paddle.Initialize({ token });
      resolve();
    };
    s.onerror = () => reject(new Error("Could not load Paddle"));
    document.head.appendChild(s);
  });
  return loading;
}

export function PaddleCheckoutButton(props: { priceId: string | undefined; workspaceId: string; email: string; label: string }) {
  const [error, setError] = useState("");
  useEffect(() => {
    if (props.priceId) void loadPaddle().catch(() => {});
  }, [props.priceId]);

  if (!props.priceId) {
    return <p className="text-[12px] text-ink-tertiary">Checkout not configured (missing Paddle price ID).</p>;
  }
  return (
    <div>
      <button
        type="button"
        className={`${primaryButton} w-full`}
        onClick={async () => {
          try {
            await loadPaddle();
            window.Paddle!.Checkout.open({
              items: [{ priceId: props.priceId, quantity: 1 }],
              customer: { email: props.email },
              customData: { workspace_id: props.workspaceId },
              settings: { successUrl: `${window.location.origin}/dashboard/billing?upgraded=1` },
            });
          } catch (e) {
            setError(e instanceof Error ? e.message : "Checkout failed");
          }
        }}
      >
        {props.label}
      </button>
      {error && <p className="mt-2 text-[12px] text-status-critical">{error}</p>}
    </div>
  );
}
