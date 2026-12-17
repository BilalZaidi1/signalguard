/** Operator details for the legal pages. Set these in the deployment's environment. */
export const LEGAL_ENTITY = process.env.NEXT_PUBLIC_LEGAL_ENTITY?.trim() || "SignalGuard";
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || null;
export const LEGAL_UPDATED = "17 December 2026";
