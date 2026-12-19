import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveSelectorByRules, type RuleDomNode } from "../journeys/rule-selectors.ts";
import { chatJson, retryAfterMs, type LlmConfig } from "../llm.ts";

// Shaped like the pruned DOM of a Salesforce Commerce Cloud product page after Add to Bag.
const PDP: RuleDomNode[] = [
  { tag: "a", ariaLabel: "Cart 1 Items", href: "/cart", text: "Bag", cssPath: 'a[href="/cart"]' },
  { tag: "button", text: "Add to Bag", cssPath: "button.add-to-cart-global" },
  { tag: "a", href: "/new-in", text: "New In", cssPath: 'a[href="/new-in"]' },
  { tag: "button", text: "Cookie Settings", cssPath: "#cookie-settings" },
  { tag: "button", text: "Accept All", cssPath: "#accept-all" },
  { tag: "input", type: "email", placeholder: "Enter your email", name: "email", text: "", cssPath: 'input[name="email"]' },
  { tag: "button", text: "Subscribe", cssPath: "button.subscribe-btn" },
  { tag: "button", text: "Proceed to Checkout", cssPath: "div > div > button", disabled: false },
];

describe("resolveSelectorByRules", () => {
  it("opens the cart through the link whose own label names it", () => {
    const r = resolveSelectorByRules("Open the cart", PDP);
    expect(r).toMatchObject({ action: "click", primary_selector: 'a[href="/cart"]', confidence: "medium" });
  });

  it("prefers the element matching every word of the step", () => {
    expect(resolveSelectorByRules("Click the ADD TO BAG button", PDP)?.primary_selector).toBe("button.add-to-cart-global");
    expect(resolveSelectorByRules("Click the ADD TO BAG button", PDP)?.fallback_selector).toBe('button:has-text("Add to Bag")');
  });

  it("accepts cookies with the accept button, not the settings button", () => {
    expect(resolveSelectorByRules("Accept cookies", PDP)?.primary_selector).toBe("#accept-all");
  });

  it("fills the matching field with the step's test email", () => {
    expect(resolveSelectorByRules("Type signalguard-test@example.com into the Email field", PDP)).toMatchObject({
      action: "fill",
      primary_selector: 'input[name="email"]',
      input_value: "signalguard-test@example.com",
    });
  });

  it("types the test address, not the field's placeholder address, into a field named by its placeholder", () => {
    const nodes: RuleDomNode[] = [
      { tag: "input", type: "text", placeholder: "your@email.com", name: "txtemail", cssPath: "#txtemail" },
      { tag: "input", type: "text", placeholder: "Search", name: "search", cssPath: "#search" },
    ];
    expect(resolveSelectorByRules("Fill the your@email.com field with qa+signalguard@example.com", nodes)).toMatchObject({
      action: "fill",
      primary_selector: "#txtemail",
      input_value: "qa+signalguard@example.com",
    });
  });

  it("returns null when nothing on the page names the step's object, or a fill has no value", () => {
    expect(resolveSelectorByRules("Click the Wishlist heart", PDP)).toBeNull();
    expect(resolveSelectorByRules("Fill the email field", PDP)).toBeNull();
  });

  it("never clicks a disabled element", () => {
    const nodes: RuleDomNode[] = [{ tag: "button", text: "Checkout", disabled: true, cssPath: "#co" }, ...PDP];
    expect(resolveSelectorByRules("Click the Checkout button", nodes)?.primary_selector).toBe("div > div > button");
  });
});

describe("rate-limited AI calls", () => {
  const config: LlmConfig = { provider: "groq", apiKey: "test", baseUrl: "https://llm.test/v1", model: "m", jsonMode: "json_object", timeoutMs: 2_000 };
  afterEach(() => vi.restoreAllMocks());

  it("reads the wait from Retry-After or the provider's reset headers", () => {
    expect(retryAfterMs(new Headers({ "retry-after": "2" }))).toBe(2000);
    expect(retryAfterMs(new Headers({ "x-ratelimit-reset-tokens": "7.66s" }))).toBe(7660);
    expect(retryAfterMs(new Headers({ "x-ratelimit-reset-requests": "1m2s" }))).toBe(62000);
    expect(retryAfterMs(new Headers({}))).toBeNull();
  });

  it("waits out a short 429 and retries once", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("{}", { status: 429, headers: { "retry-after": "0.01" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 }));
    await expect(chatJson(config, { system: "s", user: "u", schemaName: "x", schema: {} })).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up at once when the provider asks for a long wait", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 429, headers: { "retry-after": "60" } }));
    await expect(chatJson(config, { system: "s", user: "u", schemaName: "x", schema: {} })).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
