import { describe, expect, it } from "vitest";
import { CHOOSE_OPTION, EMPTY_CART_SOURCE, foldAccents } from "../journeys/commerce-words.ts";
import { optionWord, productPathScore } from "../journeys/planner.ts";

const EMPTY_CART = new RegExp(EMPTY_CART_SOURCE, "iu");
const emptyCart = (text: string) => EMPTY_CART.test(foldAccents(text).toLowerCase());
const choose = (label: string) => CHOOSE_OPTION.test(foldAccents(label).toLowerCase());

describe("choose-an-option button labels", () => {
  it("reads Nordic size, flavour and variant prompts", () => {
    expect(choose("Välj storlek")).toBe(true);
    expect(choose("Välj en variant")).toBe(true);
    expect(choose("Vælg din størrelse")).toBe(true);
    expect(choose("Vælg smag")).toBe(true);
    expect(choose("Velg en farge")).toBe(true);
    expect(choose("Valitse koko")).toBe(true);
    expect(choose("Valitse maku")).toBe(true);
  });

  it("never treats an add button as a prompt", () => {
    expect(choose("Lägg i varukorgen")).toBe(false);
    expect(choose("Add to cart")).toBe(false);
  });
});

describe("empty cart messages", () => {
  it("reads the common English and German wordings", () => {
    expect(emptyCart("There are no items in your shopping cart.")).toBe(true);
    expect(emptyCart("No products in the basket")).toBe(true);
    expect(emptyCart("Nothing in your bag yet")).toBe(true);
    expect(emptyCart("Keine Artikel im Warenkorb")).toBe(true);
    expect(emptyCart("Dein Warenkorb ist leer")).toBe(true);
  });

  it("does not fire on a cart with items", () => {
    expect(emptyCart("2 items in your cart · Subtotal $90.00")).toBe(false);
  });
});

describe("product path score", () => {
  it("scores product folders above SKU files above loose matches", () => {
    expect(productPathScore("/products/trail-runner")).toBe(10);
    expect(productPathScore("/ca_ES/26WWVW43.html")).toBe(8);
    expect(productPathScore("/collections/all")).toBe(0);
    expect(productPathScore("/pages/about-us")).toBe(0);
  });
});

describe("product path score for SKU files", () => {
  it("needs a SKU-like token, not just any digit", () => {
    expect(productPathScore("/floral-kurta/2-26-306-A-H1.html")).toBe(8);
    expect(productPathScore("/watch-accessories/POD001K.html")).toBe(8);
    expect(productPathScore("/int/2-for-good.html")).toBeLessThan(8);
    expect(productPathScore("/int/5-year-guarantee.html")).toBe(0);
    expect(productPathScore("/int/interest-free-financing.html")).toBe(0);
  });
});

describe("product path score for headless stores", () => {
  it("reads /pd/ paths and slug-plus-ID paths", () => {
    expect(productPathScore("/us/en/pd/suede-classic-sneakers/399781")).toBe(10);
    expect(productPathScore("/en/mens-trail-running-shoe/123456")).toBe(4);
    expect(productPathScore("/us/en/launch-calendar")).toBe(0);
  });
});

describe("dated and non-English info pages", () => {
  it("are not products", () => {
    expect(productPathScore("/b/polityka-prywatnosci-modivoclub-21-08-2026")).toBe(0);
    expect(productPathScore("/de/datenschutz.html")).toBe(0);
    expect(productPathScore("/landing/black-friday-2026")).toBe(0);
  });
});

describe("option word in the size step", () => {
  it("drops the verb from picker labels", () => {
    expect(optionWord("Select Size")).toBe("size");
    expect(optionWord("Choose your colour:")).toBe("colour");
    expect(optionWord("Size: M")).toBe("size");
    expect(optionWord("")).toBe("size");
  });
});
