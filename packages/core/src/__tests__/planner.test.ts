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
      steps: ["Accept the cookie banner", "Add the product to the cart", "Go to the cart", "Go to checkout"],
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
    expect(plans[0]!.steps.slice(0, 2)).toEqual(["Select the first available size", "Add the product to the cart"]);
  });
});

import { PRICE_TEXT, rankListingLinks } from "../journeys/planner.ts";
import { FIRST_AVAILABLE_OPTION_STEP } from "../journeys/builtin-steps.ts";
import { registrableDomain, sameRegistrableDomain } from "../plans.ts";

describe("registrable domains", () => {
  it("groups country stores and country-code suffixes", () => {
    expect(registrableDomain("us.khaadi.com")).toBe("khaadi.com");
    expect(sameRegistrableDomain("pk.khaadi.com", "us.khaadi.com")).toBe(true);
    expect(registrableDomain("shop.brand.com.pk")).toBe("brand.com.pk");
    expect(registrableDomain("www.brand.co.uk")).toBe("brand.co.uk");
    expect(sameRegistrableDomain("brand.com", "brand.co.uk")).toBe(false);
  });

  it("keeps different owners on shared hosting apart", () => {
    expect(sameRegistrableDomain("a.myshopify.com", "b.myshopify.com")).toBe(false);
    expect(registrableDomain("store.myshopify.com")).toBe("store.myshopify.com");
  });
});

describe("non-Shopify stores (Salesforce Commerce Cloud style)", () => {
  const links = [
    { text: "Track order", href: "https://us.khaadi.com/order-track-usa.html" },
    { text: "Terms", href: "https://us.khaadi.com/terms-condition-usa.html" },
    { text: "About us", href: "https://us.khaadi.com/aboutus-US.html" },
    { text: "Cloth care", href: "https://us.khaadi.com/cloth-care.html" },
    { text: "", href: "https://us.khaadi.com/floral-mint-kurta/2-26-306-A-H1-VG_MULTI.html?source=recommendation", price: true },
    { text: "Ready to wear", href: "https://us.khaadi.com/ready-to-wear/", nav: true },
    { text: "Kurta", href: "https://us.khaadi.com/ready-to-wear/essentials/kurta/", nav: true },
    { text: "Help", href: "https://us.khaadi.com/help", nav: true },
    { text: "Login", href: "https://us.khaadi.com/on/demandware.store/Sites-Khaadi_US-Site/en_US/Login-OAuthLogin?x=1" },
  ];

  it("ranks the SKU-style product page first and never an info page", () => {
    const ranked = rankProductLinks(links, "us.khaadi.com");
    expect(ranked[0]).toBe("https://us.khaadi.com/floral-mint-kurta/2-26-306-A-H1-VG_MULTI.html");
    expect(ranked).toHaveLength(1);
  });

  it("finds category pages from the navigation when the homepage has no products", () => {
    const listings = rankListingLinks(links, "us.khaadi.com");
    expect(listings[0]).toBe("https://us.khaadi.com/ready-to-wear/");
    expect(listings).toContain("https://us.khaadi.com/ready-to-wear/essentials/kurta/");
    expect(listings.some((u) => /help|demandware|order-track/.test(u))).toBe(false);
  });

  it("reads prices in rupees and other currencies", () => {
    for (const t of ["Rs. 2,500", "PKR 4,990", "USD 30.00", "₨ 1,200", "AED 99", "1.299 kr", "€ 45"]) expect(PRICE_TEXT.test(t)).toBe(true);
    expect(PRICE_TEXT.test("New arrivals")).toBe(false);
  });

  it("detects Salesforce Commerce Cloud", () => {
    expect(detectPlatform(["https://us.khaadi.com/on/demandware.static/Sites-Khaadi_US-Site/-/en_US/v1/js/main.js"])).toBe("salesforce");
  });

  it("plans the size step the built-in picker runs, and ignores wishlist buttons", () => {
    const page = { url: "https://us.khaadi.com/floral-mint-kurta/2-26-306-A-H1-VG_MULTI.html", title: "", links: [{ text: "Bag", href: "https://us.khaadi.com/cart" }], forms: [], platformHints: [] };
    const plans = planJourneysHeuristic({
      hostname: "us.khaadi.com",
      cmpDetected: null,
      platform: "salesforce",
      home: { ...page, url: "https://us.khaadi.com/", buttons: [] },
      product: { ...page, buttons: ["Add to Wishlist", "Add to Bag"], productForm: { submitText: "Add to Bag", hasVariantPicker: true, variantLabel: "size" } },
      leadPage: null,
    });
    expect(plans[0]!.steps).toEqual(["Select the first available size", "Add the product to the cart", "Go to the cart", "Go to checkout"]);
    expect(FIRST_AVAILABLE_OPTION_STEP.test(plans[0]!.steps[0]!)).toBe(true);
    expect(FIRST_AVAILABLE_OPTION_STEP.test("Select size M")).toBe(false);

    const noForm = planJourneysHeuristic({
      hostname: "us.khaadi.com",
      cmpDetected: null,
      platform: "unknown",
      home: { ...page, url: "https://us.khaadi.com/", buttons: [] },
      product: { ...page, buttons: ["Add to Wishlist", "Add to Bag — Rs. 2,500"] },
      leadPage: null,
    });
    expect(noForm[0]!.steps[0]).toBe("Add the product to the cart");
    expect(noForm[0]!.confidence).toBe("high");

    const wishlistOnly = planJourneysHeuristic({
      hostname: "us.khaadi.com",
      cmpDetected: null,
      platform: "unknown",
      home: { ...page, url: "https://us.khaadi.com/", buttons: [] },
      product: { ...page, buttons: ["Add to Wishlist"] },
      leadPage: null,
    });
    expect(wishlistOnly[0]!.confidence).toBe("medium");
  });
});
