import { z } from "zod";

export const SCHEDULE_PRESETS = ["daily_06", "every_12h", "every_6h"] as const;
export const PROXY_REGIONS = ["eu", "us", "uk"] as const;

export const JourneyStepSchema = z.object({
  order: z.number().int().min(1).max(6),
  natural_desc: z.string().min(3).max(200),
  action: z.enum(["click", "fill", "select", "wait", "navigate"]),
  primary_selector: z.string().min(1).max(500),
  fallback_selector: z.string().min(1).max(500),
  input_value: z.string().max(500).nullable(),
});

export const BaselineAssertionSchema = z.object({
  step_order: z.number().int().min(0).max(6),
  consent_state: z.enum(["pre_consent", "reject_all", "accept_all"]),
  vendor: z.enum(["ga4", "google_ads", "meta_pixel", "tiktok_pixel"]),
  tag_id: z.string().min(1).max(64),
  event_name: z.string().min(1).max(80),
  required_params: z
    .array(z.object({ key: z.string().min(1).max(64), rule: z.enum(["numeric_gt_zero", "iso_4217", "non_empty_string"]) }))
    .max(10),
  max_fires: z.number().int().min(0).max(50),
  forbidden: z.boolean(),
});

export const CalibrationRequestSchema = z.object({
  domain_id: z.string().uuid(),
  start_url: z.string().url().max(2000),
  instructions: z.array(z.string().trim().min(3).max(200)).min(1).max(6),
});

export const JourneyDraftSchema = z.object({
  domain_id: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  start_url: z.string().url().max(2000),
  proxy_region: z.enum(PROXY_REGIONS),
  schedule_preset: z.enum(SCHEDULE_PRESETS),
  steps: z.array(JourneyStepSchema).min(1).max(6),
  assertions: z.array(BaselineAssertionSchema).min(1).max(60),
});

export type JourneyDraft = z.infer<typeof JourneyDraftSchema>;

/** True when the URL's host is the monitored domain or one of its subdomains. */
export function urlBelongsToDomain(url: string, hostname: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    const d = hostname.toLowerCase().replace(/^www\./, "");
    return h === hostname.toLowerCase() || h === d || h.endsWith(`.${d}`);
  } catch {
    return false;
  }
}
