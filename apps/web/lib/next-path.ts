/** Where sign-in may send someone afterwards: the dashboard or an invite link, never another site. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || next.startsWith("//") || next.includes("\\")) return "/dashboard";
  if (next === "/dashboard" || next.startsWith("/dashboard/") || next.startsWith("/dashboard?")) return next;
  if (/^\/invite\/[A-Za-z0-9_-]{20,100}$/.test(next)) return next;
  return "/dashboard";
}
