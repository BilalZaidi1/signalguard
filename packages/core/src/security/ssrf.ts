const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/;
const IPV6_LITERAL = /^\[?[0-9a-fA-F:]+\]?$/;

export class SsrfValidationError extends Error {
  constructor(
    public readonly code: "ERR_INVALID_URL" | "ERR_BLOCKED_TARGET_HOST",
    message: string
  ) {
    super(message);
    this.name = "SsrfValidationError";
  }
}

export function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 metadata/link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a >= 224) return true; // multicast/reserved
  return false;
}

export function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.replace(/^\[|\]$/g, "").toLowerCase();
  if (normalized === "::1" || normalized === "::") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // fc00::/7
  if (/^fe[89ab]/i.test(normalized)) return true; // fe80::/10
  if (normalized.startsWith("::ffff:")) {
    const mappedV4 = normalized.slice(7);
    if (IPV4_LITERAL.test(mappedV4)) return isPrivateIpv4(mappedV4);
  }
  return false;
}

export function normalizeAndValidateTargetUrl(rawInput: string): URL {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new SsrfValidationError(
      "ERR_INVALID_URL",
      "Enter a valid public website URL under 2,048 characters."
    );
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new SsrfValidationError(
      "ERR_INVALID_URL",
      "Enter a valid public website URL (e.g., https://store.com)."
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfValidationError("ERR_INVALID_URL", "Only HTTP and HTTPS URLs are supported.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    IPV4_LITERAL.test(host) ||
    IPV6_LITERAL.test(host)
  ) {
    throw new SsrfValidationError(
      "ERR_BLOCKED_TARGET_HOST",
      "Private IP addresses and internal hostnames cannot be audited."
    );
  }

  return parsed;
}

interface DohAnswer {
  type: number;
  data: string;
}

async function resolveDohRecords(hostname: string, type: "A" | "AAAA"): Promise<string[]> {
  const res = await fetch(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`,
    { headers: { Accept: "application/dns-json" } }
  );
  if (!res.ok) return [];
  const json = (await res.json()) as { Answer?: DohAnswer[] };
  return (json.Answer ?? [])
    .filter((a) => (type === "A" ? a.type === 1 : a.type === 28))
    .map((a) => a.data);
}

export async function assertPublicHostnameDns(hostname: string): Promise<void> {
  const [aRecords, aaaaRecords] = await Promise.all([
    resolveDohRecords(hostname, "A"),
    resolveDohRecords(hostname, "AAAA"),
  ]);

  if (aRecords.length === 0 && aaaaRecords.length === 0) {
    throw new SsrfValidationError(
      "ERR_INVALID_URL",
      `Could not resolve public DNS records for ${hostname}.`
    );
  }

  for (const ip of aRecords) {
    if (isPrivateIpv4(ip)) {
      throw new SsrfValidationError(
        "ERR_BLOCKED_TARGET_HOST",
        "Target hostname resolves to a restricted private IPv4 range."
      );
    }
  }
  for (const ip of aaaaRecords) {
    if (isPrivateIpv6(ip)) {
      throw new SsrfValidationError(
        "ERR_BLOCKED_TARGET_HOST",
        "Target hostname resolves to a restricted private IPv6 range."
      );
    }
  }
}
