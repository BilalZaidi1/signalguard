import { z } from "zod";
import type { AssertionViolation, IncidentCategory } from "@signalguard/core";

export const IncidentTicketSchema = z.object({
  executive_impact: z.string().min(10).max(200),
  technical_root_cause: z.string().min(10).max(600),
  remediation_steps: z.array(z.string().min(5)).min(1).max(6),
  code_or_gtm_snippet: z.string().nullable(),
  confidence: z.enum(["high", "medium"]),
});

export type IncidentTicket = z.infer<typeof IncidentTicketSchema> & {
  markdown_export: string;
  ai_fallback_used: boolean;
};

function formatMarkdownTicket(params: {
  hostname: string;
  journeyName: string;
  targetUrl: string;
  severity: "critical" | "warning";
  category: IncidentCategory;
  incidentUrl: string;
  ticket: z.infer<typeof IncidentTicketSchema>;
}): string {
  const lines = [
    `### [${params.severity.toUpperCase()}] SignalGuard: ${params.category.replace(/_/g, " ")} on ${params.hostname}`,
    `**Journey:** ${params.journeyName}  `,
    `**URL:** ${params.targetUrl}  `,
    `**Timestamp (UTC):** ${new Date().toISOString()}`,
    "",
    `**Executive Impact:** ${params.ticket.executive_impact}`,
    "",
    `**Technical Root Cause:** ${params.ticket.technical_root_cause}`,
    "",
    "**Remediation Steps:**",
    ...params.ticket.remediation_steps.map((s, idx) => `${idx + 1}. ${s}`),
  ];

  if (params.ticket.code_or_gtm_snippet) {
    lines.push("", "```js", params.ticket.code_or_gtm_snippet, "```");
  }

  lines.push("", `Full Verified Diff & Network Trace: ${params.incidentUrl}`);
  return lines.join("\n");
}

function buildDeterministicFallbackTicket(
  violation: AssertionViolation,
  hostname: string
): z.infer<typeof IncidentTicketSchema> {
  const templates: Record<IncidentCategory, z.infer<typeof IncidentTicketSchema>> = {
    pre_consent_leak: {
      executive_impact: `${violation.vendor.toUpperCase()} transmitted user data on ${hostname} before consent interaction, creating GDPR exposure.`,
      technical_root_cause: violation.message,
      remediation_steps: [
        `Open GTM and require 'ad_storage' (and 'analytics_storage' for GA4) under Consent Settings for tag ${violation.tag_id}.`,
        "Ensure gtag('consent', 'default', ...) executes before the GTM container loads.",
      ],
      code_or_gtm_snippet:
        "gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });",
      confidence: "high",
    },
    reject_leak: {
      executive_impact: `${violation.vendor.toUpperCase()} continued firing after users clicked Reject All on ${hostname}.`,
      technical_root_cause: violation.message,
      remediation_steps: [
        "Verify your CMP 'Reject All' callback pushes a consent update denying ad_storage and analytics_storage.",
        `Confirm ${violation.vendor.toUpperCase()} (${violation.tag_id}) is not hardcoded in theme files outside GTM.`,
      ],
      code_or_gtm_snippet: "gtag('consent', 'update', { ad_storage: 'denied', analytics_storage: 'denied' });",
      confidence: "high",
    },
    missing_event: {
      executive_impact: `${violation.vendor.toUpperCase()} stopped receiving "${violation.event_name}" conversion events on ${hostname}, degrading automated ad bidding.`,
      technical_root_cause: violation.message,
      remediation_steps: [
        `Verify GTM trigger firing "${violation.event_name}" still matches the storefront's current dataLayer event name.`,
        "Check recent Shopify theme or Customer Events deploys for JavaScript errors blocking pixel dispatch.",
      ],
      code_or_gtm_snippet: null,
      confidence: "medium",
    },
    param_drop: {
      executive_impact: `${violation.vendor.toUpperCase()} "${violation.event_name}" dropped required revenue or deduplication parameters on ${hostname}.`,
      technical_root_cause: violation.message,
      remediation_steps: [
        "Inspect GTM Data Layer Variables mapped to value, currency, and event_id.",
        "Confirm the storefront pushes a numeric value greater than 0 and valid 3-letter ISO currency code before firing the tag.",
      ],
      code_or_gtm_snippet:
        "window.dataLayer.push({ event: 'add_to_cart', ecommerce: { value: 49.00, currency: 'USD' } });",
      confidence: "high",
    },
    duplicate_fire: {
      executive_impact: `${violation.vendor.toUpperCase()} "${violation.event_name}" double-fired on ${hostname}, inflating reported ROAS.`,
      technical_root_cause: violation.message,
      remediation_steps: [
        `Audit GTM, theme.liquid, and Shopify Customer Events to remove duplicate ${violation.tag_id} initializations.`,
      ],
      code_or_gtm_snippet: null,
      confidence: "high",
    },
    consent_mode_error: {
      executive_impact: `Google Consent Mode v2 failed to transition properly on ${hostname}, impacting conversion modeling.`,
      technical_root_cause: violation.message,
      remediation_steps: [
        "Verify all four Consent Mode v2 parameters (ad_storage, analytics_storage, ad_user_data, ad_personalization) update upon CMP acceptance.",
      ],
      code_or_gtm_snippet:
        "gtag('consent', 'update', { ad_storage: 'granted', analytics_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' });",
      confidence: "high",
    },
  };

  return templates[violation.category];
}

export async function generateIncidentFixTicket(params: {
  hostname: string;
  journeyName: string;
  targetUrl: string;
  incidentUrl: string;
  violation: AssertionViolation;
  beforeSnapshot: unknown;
  afterSnapshot: unknown;
  consoleErrors: string[];
}): Promise<IncidentTicket> {
  const apiKey = process.env.OPENAI_API_KEY;
  const fallback = buildDeterministicFallbackTicket(params.violation, params.hostname);

  if (!apiKey) {
    return {
      ...fallback,
      ai_fallback_used: true,
      markdown_export: formatMarkdownTicket({
        hostname: params.hostname,
        journeyName: params.journeyName,
        targetUrl: params.targetUrl,
        severity: params.violation.severity,
        category: params.violation.category,
        incidentUrl: params.incidentUrl,
        ticket: fallback,
      }),
    };
  }

  const promptPayload = JSON.stringify({
    hostname: params.hostname,
    journey: params.journeyName,
    violation: params.violation,
    last_known_good: params.beforeSnapshot,
    current_failed: params.afterSnapshot,
    console_errors: params.consoleErrors.slice(0, 15),
  });

  // 1 primary attempt + 1 retry (8,000ms timeout each)
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);

    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-6.1-terra",
          temperature: 0.1,
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "signalguard_incident_ticket",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                required: [
                  "executive_impact",
                  "technical_root_cause",
                  "remediation_steps",
                  "code_or_gtm_snippet",
                  "confidence",
                ],
                properties: {
                  executive_impact: { type: "string" },
                  technical_root_cause: { type: "string" },
                  remediation_steps: { type: "array", items: { type: "string" } },
                  code_or_gtm_snippet: { type: ["string", "null"] },
                  confidence: { type: "string", enum: ["high", "medium"] },
                },
              },
            },
          },
          messages: [
            {
              role: "system",
              content:
                "You are a senior MarTech & GTM observability engineer. Diagnose conversion tag and consent regressions strictly from the supplied Before/After JSON payload diffs and console errors. Never speculate beyond observed payloads. Keep remediation concrete and copy-paste ready.",
            },
            { role: "user", content: promptPayload },
          ],
        }),
      });

      if (!res.ok) continue;
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = json.choices?.[0]?.message?.content;
      if (!content) continue;

      const parsed = IncidentTicketSchema.safeParse(JSON.parse(content));
      if (parsed.success) {
        return {
          ...parsed.data,
          ai_fallback_used: false,
          markdown_export: formatMarkdownTicket({
            hostname: params.hostname,
            journeyName: params.journeyName,
            targetUrl: params.targetUrl,
            severity: params.violation.severity,
            category: params.violation.category,
            incidentUrl: params.incidentUrl,
            ticket: parsed.data,
          }),
        };
      }
    } catch {
      // Retry once then use deterministic fallback
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ...fallback,
    ai_fallback_used: true,
    markdown_export: formatMarkdownTicket({
      hostname: params.hostname,
      journeyName: params.journeyName,
      targetUrl: params.targetUrl,
      severity: params.violation.severity,
      category: params.violation.category,
      incidentUrl: params.incidentUrl,
      ticket: fallback,
    }),
  };
}
