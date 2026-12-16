import type { MetadataRoute } from "next";
import { TOOL_PAGES } from "@/lib/tools";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://signalguard.dev";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: APP_URL, changeFrequency: "weekly", priority: 1 },
    { url: `${APP_URL}/tools`, changeFrequency: "monthly", priority: 0.8 },
    ...["terms", "privacy", "refunds"].map((p) => ({ url: `${APP_URL}/${p}`, changeFrequency: "yearly" as const, priority: 0.3 })),
    ...TOOL_PAGES.map((t) => ({
      url: `${APP_URL}/tools/${t.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
}
