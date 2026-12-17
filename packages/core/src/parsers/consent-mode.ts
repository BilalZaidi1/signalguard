import type { DecodedConsentModeV2, GcdSignalState } from "../types.ts";

const GCS_MAP: Record<
  string,
  { ad_storage: "granted" | "denied"; analytics_storage: "granted" | "denied" }
> = {
  G100: { ad_storage: "denied", analytics_storage: "denied" },
  G101: { ad_storage: "denied", analytics_storage: "granted" },
  G110: { ad_storage: "granted", analytics_storage: "denied" },
  G111: { ad_storage: "granted", analytics_storage: "granted" },
};

const GCD_CHAR_MAP: Record<string, GcdSignalState> = {
  l: "unset",
  p: "denied_default",
  q: "denied_default_and_update",
  r: "denied_to_granted",
  m: "denied_update_only",
  t: "granted_default",
  n: "granted_update_only",
  u: "granted_to_denied",
  v: "granted_default_and_update",
};

const GCD_PATTERN = /^1\d([a-z])\d([a-z])\d([a-z])\d([a-z])\d/i;

export function decodeConsentModeV2(
  gcs?: string | null,
  gcd?: string | null
): DecodedConsentModeV2 | null {
  const cleanGcs = gcs?.trim().toUpperCase() || null;
  const cleanGcd = gcd?.trim().toLowerCase() || null;

  if (!cleanGcs && !cleanGcd) {
    return null;
  }

  const gcsDecoded = cleanGcs
    ? GCS_MAP[cleanGcs] ?? { ad_storage: "unknown", analytics_storage: "unknown" }
    : null;

  let gcdDecoded: DecodedConsentModeV2["gcd_decoded"] = null;
  if (cleanGcd) {
    const match = cleanGcd.match(GCD_PATTERN);
    if (match && match[1] && match[2] && match[3] && match[4]) {
      gcdDecoded = {
        ad_storage: GCD_CHAR_MAP[match[1]] ?? "unknown",
        analytics_storage: GCD_CHAR_MAP[match[2]] ?? "unknown",
        ad_user_data: GCD_CHAR_MAP[match[3]] ?? "unknown",
        ad_personalization: GCD_CHAR_MAP[match[4]] ?? "unknown",
      };
    }
  }

  return {
    gcs: cleanGcs,
    gcs_decoded: gcsDecoded,
    gcd: cleanGcd,
    gcd_decoded: gcdDecoded,
  };
}

export function isConsentGrantedInState(cm: DecodedConsentModeV2 | null): boolean {
  if (!cm) return false;
  if (
    cm.gcs_decoded &&
    (cm.gcs_decoded.ad_storage === "granted" || cm.gcs_decoded.analytics_storage === "granted")
  ) {
    return true;
  }
  if (cm.gcd_decoded) {
    const grantedStates: GcdSignalState[] = [
      "granted_default",
      "granted_update_only",
      "granted_default_and_update",
      "denied_to_granted",
    ];
    return (
      grantedStates.includes(cm.gcd_decoded.ad_storage) ||
      grantedStates.includes(cm.gcd_decoded.analytics_storage)
    );
  }
  return false;
}
