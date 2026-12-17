/**
 * Which sign-in methods Supabase Auth has turned on, read from its public settings endpoint
 * so the sign-in page only offers what works. Cached for 5 minutes.
 */
export async function enabledAuthProviders(): Promise<{ google: boolean }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return { google: false };
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) return { google: true };
    const body = (await res.json()) as { external?: Record<string, boolean> };
    return { google: Boolean(body.external?.google) };
  } catch {
    // Settings unreachable: keep offering Google rather than hiding a working option.
    return { google: true };
  }
}
