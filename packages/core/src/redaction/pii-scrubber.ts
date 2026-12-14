const PII_KEY_REGEX =
  /^(em|ph|fn|ln|ct|st|zp|db|ge|email|phone|user_email|ud\[.*\]|user_data\..*|sha256_.*|external_id)$/i;

const EMAIL_VALUE_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_DIGIT_REGEX = /^\+?\d[\d\s().-]{8,16}\d$/;

// Numeric keys that legitimately contain 10+ digit IDs or Unix timestamps
const SAFE_NUMERIC_KEYS = new Set([
  "id",
  "tid",
  "cid",
  "eid",
  "event_id",
  "_s",
  "ts",
  "timestamp",
  "r",
  "random",
  "sid",
  "sct",
  "seg",
  "tfd",
]);

export const REDACTED_MARKER = "[REDACTED_PII]";

export function scrubStringValue(key: string, value: string): string {
  if (PII_KEY_REGEX.test(key)) {
    return REDACTED_MARKER;
  }

  let sanitized = value.replace(EMAIL_VALUE_REGEX, REDACTED_MARKER);

  if (!SAFE_NUMERIC_KEYS.has(key.toLowerCase())) {
    const trimmed = sanitized.trim();
    if (PHONE_DIGIT_REGEX.test(trimmed)) {
      const digitsOnly = trimmed.replace(/\D/g, "");
      // Avoid redacting standard 10-digit or 13-digit Unix timestamps (2020-2035)
      const isUnixTs =
        (digitsOnly.length === 10 && digitsOnly.startsWith("17")) ||
        (digitsOnly.length === 13 && digitsOnly.startsWith("17"));
      if (!isUnixTs && digitsOnly.length >= 10 && digitsOnly.length <= 15) {
        sanitized = REDACTED_MARKER;
      }
    }
  }

  return sanitized;
}

export function sanitizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const cleanedParams = new URLSearchParams();
    parsed.searchParams.forEach((val, key) => {
      cleanedParams.append(key, scrubStringValue(key, val));
    });
    parsed.search = cleanedParams.toString();
    return parsed.toString();
  } catch {
    return rawUrl.replace(EMAIL_VALUE_REGEX, REDACTED_MARKER);
  }
}

export function scrubObjectDeep<T>(input: T, depth = 0): T {
  if (depth > 8 || input === null || input === undefined) {
    return input;
  }
  if (typeof input === "string") {
    return input.replace(EMAIL_VALUE_REGEX, REDACTED_MARKER) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.slice(0, 100).map((item) => scrubObjectDeep(item, depth + 1)) as unknown as T;
  }
  if (typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (PII_KEY_REGEX.test(k)) {
        out[k] = REDACTED_MARKER;
      } else if (typeof v === "string") {
        out[k] = scrubStringValue(k, v);
      } else if (typeof v === "object" && v !== null) {
        out[k] = scrubObjectDeep(v, depth + 1);
      } else {
        out[k] = v;
      }
    }
    return out as T;
  }
  return input;
}
