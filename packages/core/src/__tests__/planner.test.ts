import { describe, expect, it } from "vitest";
import { detectPlatform, planJourneys, planJourneysHeuristic, rankProductLinks, type SiteScan } from "../journeys/planner.ts";

const home = {
  url: "https://shop.example.com/",
  title: "Example",
  links: [
    { text: "All products", href: "https://shop.example.com/collections/all" },
    { text: "Gift card", href: "https://shop.example.com/products/gift-card" },
    { text: "Trail Runner $120", href: "https://shop.example.com/products/trail-runner?variant=1" },
    { text: "Other site", href: "https://evil.example.org/products/x" },
    { text: "Cart", href: "https://shop.example.com/cart" },
  ],
  buttons: ["Menu"],
  forms: [{ fields: [{ label: "Email", type: "email" }], submitText: "Subscribe" }],
  platformHints: ["cdn.shopify.com"],
};

describe("journey planner", () => {
  it("detects the platform", () => {
    expect(detectPlatform(["https://cdn.shopify.com/s/x.js"])).toBe("shopify");
    expect(detectPlatform(["wp-content/plugins/woocommerce"])).toBe("woocommerce");
    expect(detectPlatform([])).toBe("unknown");
  });

  it("ranks same-site product links, skipping gift cards and other hosts", () => {
    const ranked = rankProductLinks(home.links, "shop.example.com");
    expect(ranked[0]).toBe("https://shop.example.com/products/trail-runner");
    expect(ranked).not.toContain("https://evil.example.org/products/x");
    expect(ranked.at(-1)).toBe("https://shop.example.com/products/gift-card");
  });

  const scan: SiteScan = {
    hostname: "shop.example.com",
    cmpDetected: "OneTrust",
    platform: "shopify",
    home,
    product: { ...home, url: "https://shop.example.com/products/trail-runner", buttons: ["Add to bag", "Size guide"], forms: [] },
    leadPage: null,
  };

  it("plans a checkout journey with the real button text and a newsletter form", () => {
    const plans = planJourneysHeuristic(scan);
    expect(plans[0]).toMatchObject({
      kind: "checkout",
      start_url: "https://shop.example.com/products/trail-runner",
      steps: ["Click Accept all on the cookie banner", "Click the Add to bag button", "Open the cart", "Click the Checkout button"],
      confidence: "high",
    });
    expect(plans[1]).toMatchObject({ kind: "lead_form", name: "Newsletter signup", start_url: "https://shop.example.com/" });
  });

  it("falls back to rules without an AI key", async () => {
    const r = await planJourneys(scan, null);
    expect(r.source).toBe("rules");
    expect(r.plans).toHaveLength(2);
  });
});

describe("product form handling", () => {
  it("uses the main product form button and adds a size step", () => {
    const page = { url: "https://s.example.com/products/sock", title: "", links: [], buttons: ["QUICK ADD", "Add to Cart — $16"], forms: [], platformHints: [] };
    const plans = planJourneysHeuristic({
      hostname: "s.example.com",
      cmpDetected: null,
      platform: "shopify",
      home: { ...page, url: "https://s.example.com/" },
      product: { ...page, productForm: { submitText: "Add to Cart — $16", hasVariantPicker: true, variantLabel: "Size: M" } },
      leadPage: null,
    });
    expect(plans[0]!.steps.slice(0, 2)).toEqual(["Select the first available size", "Click the Add to Cart button"]);
  });
});
