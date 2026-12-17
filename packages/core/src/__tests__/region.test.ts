import { describe, expect, it } from "vitest";
import { inferStoreRegion } from "../region.ts";

describe("inferStoreRegion", () => {
  it("reads EU and UK country domains, including second-level ones", () => {
    expect(inferStoreRegion({ hostname: "shop.example.de" })).toEqual({ region: "eu", country: "DE", basis: ".de domain" });
    expect(inferStoreRegion({ hostname: "www.store.co.uk" })).toMatchObject({ region: "eu", country: "GB" });
    expect(inferStoreRegion({ hostname: "brand.eu" })).toMatchObject({ region: "eu", country: null });
  });

  it("reads other country domains as outside the EU", () => {
    expect(inferStoreRegion({ hostname: "pk.sapphireonline.pk" })).toEqual({ region: "non_eu", country: "PK", basis: ".pk domain" });
    expect(inferStoreRegion({ hostname: "shop.com.au" })).toMatchObject({ region: "non_eu", country: "AU" });
  });

  it("falls back to prices for generic domains", () => {
    expect(inferStoreRegion({ hostname: "gymshark.com", currencies: ["GBP", null] })).toEqual({ region: "eu", country: null, basis: "prices in GBP" });
    expect(inferStoreRegion({ hostname: "allbirds.com", currencies: ["usd", "USD"] })).toEqual({ region: "non_eu", country: null, basis: "prices in USD" });
    expect(inferStoreRegion({ hostname: "brand.io", currencies: ["EUR", "USD"] })).toMatchObject({ region: "eu" });
  });

  it("says unknown when nothing points anywhere", () => {
    expect(inferStoreRegion({ hostname: "brand.shop" })).toEqual({ region: "unknown", country: null, basis: null });
    expect(inferStoreRegion({ hostname: "brand.co", currencies: ["", "x"] })).toEqual({ region: "unknown", country: null, basis: null });
  });
});
