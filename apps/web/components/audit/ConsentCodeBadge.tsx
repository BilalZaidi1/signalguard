"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { HelpCircle } from "lucide-react";
import type { DecodedConsentModeV2 } from "@signalguard/core";

export function ConsentCodeBadge({
  consentMode,
}: {
  consentMode: DecodedConsentModeV2;
}) {
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-[14px] border border-border-hairline bg-subtle px-2 py-0.5 font-mono text-[12px] font-medium text-ink-primary transition-colors hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ink-primary focus-visible:outline-none"
          >
            {consentMode.gcs && <span>gcs={consentMode.gcs}</span>}
            {consentMode.gcd && <span className="text-ink-secondary">gcd={consentMode.gcd}</span>}
            <HelpCircle className="h-3 w-3 text-ink-tertiary" aria-hidden="true" />
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            sideOffset={6}
            className="z-50 max-w-xs rounded-[22px] border border-border-hairline bg-surface p-3 text-[12px] text-ink-primary shadow-[0_8px_24px_-6px_rgba(9,9,11,0.08)]"
          >
            <div className="mb-2 text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
              Google Consent Mode v2 Decoded
            </div>
            {consentMode.gcd_decoded && (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px]">
                <dt className="text-ink-secondary">ad_storage</dt>
                <dd className="text-right font-medium">{consentMode.gcd_decoded.ad_storage}</dd>
                <dt className="text-ink-secondary">analytics_storage</dt>
                <dd className="text-right font-medium">{consentMode.gcd_decoded.analytics_storage}</dd>
                <dt className="text-ink-secondary">ad_user_data</dt>
                <dd className="text-right font-medium">{consentMode.gcd_decoded.ad_user_data}</dd>
                <dt className="text-ink-secondary">ad_personalization</dt>
                <dd className="text-right font-medium">
                  {consentMode.gcd_decoded.ad_personalization}
                </dd>
              </dl>
            )}
            <p className="mt-2.5 border-t border-border-hairline pt-2 font-sans text-[11px] leading-snug text-ink-tertiary">
              Decoded from Google&apos;s diagnostic <code className="font-mono">gcd</code> network
              parameter; verified alongside <code className="font-mono">gcs</code> and observed
              cookie behavior.
            </p>
            <Tooltip.Arrow className="fill-surface" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
