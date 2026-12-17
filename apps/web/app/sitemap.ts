import type { MetadataRoute } from "next";
import { HELP_ARTICLES } from "@/lib/help";
import { TOOL_PAGES } from "@/lib/tools";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://signalguard.dev";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: APP_URL, changeFrequency: "weekly", priority: 1 },
    { url: `${APP_URL}/tools`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${APP_URL}/help`, changeFrequency: "monthly", priority: 0.6 },
    ...HELP_ARTICLES.map((a) => ({ url: `${APP_URL}/help/${a.slug}`, changeFrequency: "monthly" as const, priority: 0.5 })),
    { url: `${APP_URL}/changelog`, changeFrequency: "weekly", priority: 0.4 },
    ...["terms", "privacy", "refunds"].map((p) => ({ url: `${APP_URL}/${p}`, changeFrequency: "yearly" as const, priority: 0.3 })),
    ...TOOL_PAGES.map((t) => ({
      url: `${APP_URL}/tools/${t.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
}
