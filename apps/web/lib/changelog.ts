/** Public changelog. List only what customers can use today. */
export interface ChangelogRelease {
  version: string;
  date: string;
  title: string;
  changes: string[];
}

export const CHANGELOG: ChangelogRelease[] = [
  {
    version: "1.4.1",
    date: "19 December 2026",
    title: "The scan finds and plans more stores",
    changes: [
      "When the scan can't plan a checkout, the journey builder lists the product pages it read: scan again from one, or calibrate the built-in checkout steps on it in one click.",
      "A calibration that fails on a checkout offers Try another product and Use the built-in checkout steps, and a store's bot check links straight to the allowlist settings.",
      "The scan reads more catalogs: Google Shopping product feeds, gzipped sitemaps, sitemaps served from another host such as a CDN, and sitemaps that mix products with blog, campaign and help pages.",
      "On country and language stores (/en_US/, /us/en/), the scan reads that locale's sitemap and picks products in the language you landed on.",
      "More product pages are recognised: /pd/ paths and slug-plus-ID URLs on headless stores, and product pages that list many marked-up recommendations. Info pages that end in .html, policy pages in other languages and dated campaign pages are skipped.",
      "Product pages with one clear Add to cart button are preferred over sets, outfits and bundles.",
      "Add to cart buttons drawn as custom elements, the main button inside a product-grid layout, and buttons whose own class mentions an upsell script are found. A sold-out item in a recommendations carousel no longer marks the product as sold out.",
      "The cart icon is found in more top bars, including links outside the page header and labels such as Indkøbskurv.",
      "Size pickers are read on more stores: a label above the picker, a picker next to the Add to cart button, and sizes that only look disabled because of the store's styling. When the first size leaves the button disabled, the next one is tried.",
      "A bot check that appears partway through a journey, on the cart page for example, is reported as the store's bot protection with how to let SignalGuard through, instead of as a failed step.",
      "Option prompts in Swedish, Danish, Norwegian and Finnish, and more empty-cart messages, are understood.",
      "A scan or calibration that runs out of computing time on a heavy store now says so and what to try, instead of showing an HTTP error, and a scan is no longer retried when a retry would stop the same way.",
    ],
  },
  {
    version: "1.4",
    date: "19 December 2026",
    title: "Checkout journeys that work on any store",
    changes: [
      "Checkout journeys are built from five built-in steps (accept cookies, choose a size, add to cart, go to the cart, go to checkout) that find the right element afresh on every run, in any language and on any store platform.",
      "Size and option pickers: plain size buttons, products that need two choices (waist and length), colour swatches without text, dropdowns that open a list of rows, and one-size products whose button waits for the size.",
      "Add to cart is confirmed. On Shopify the cart itself is checked, so a product that never arrives fails at that step with a clear reason instead of at checkout.",
      "Checkout continues as a guest when a sign-in panel opens, enters a sample ZIP or postal code when the cart asks for one, and finds checkout buttons drawn as links or plain text.",
      "When a mini cart's Checkout button only opens the cart page, the journey carries on from the cart page's own button. When a popup (a free-samples offer, for example) blocks the mini cart's checkout, the click is retried from the cart page.",
      "A checkout button hidden under a shipping-protection or free-returns app's button is clicked directly, and payment buttons (PayPal, Apple Pay, Klarna) and referral links are never mistaken for checkout.",
      "Stores that only allow checkout after a sign-in or registration end the journey at that step, with a note saying so. Journeys never sign in.",
      "Calibration shows a Good to know list: what SignalGuard worked around on the store, such as a step with nothing to choose.",
      "The scan finds products through the store's own catalog and sitemap, skips sold-out products (every size struck through, or a Notify me button) and tries another.",
      "Scan from a specific product page with the new Start from a product page field, and see which pages the scan read.",
      "Cookie banners whose buttons are plain text are accepted, and newsletter popups (including ones drawn in a frame) are closed, even on stores that mark the whole page with a cookie class.",
      "Bot protection that blocks the scan is named (Cloudflare, DataDome, Akamai and others), with how to let SignalGuard through.",
      "Lead-form journeys type the test address even when the email field's only label is an example address.",
    ],
  },
  {
    version: "1.3.1",
    date: "17 December 2026",
    title: "Journey planning that works on more stores",
    changes: [
      "Scan site & plan follows a store's country redirect (pk.example.com to us.example.com), explains it, and offers to add the site you landed on as its own domain with the plan ready.",
      "Product pages are found on stores that aren't built like Shopify, such as Salesforce Commerce Cloud: the scan reads product data and follows category pages when the homepage links to no products.",
      "A new built-in step, \"Select the first available size\", picks the first in-stock size or colour on every run, including pickers drawn over hidden radio buttons.",
      "Newsletter, discount and country popups are closed before each step. Cookie banners and cart drawers are left alone.",
      "Steps still resolve when the AI is rate-limited or unavailable, by matching the step's words to the page.",
      "A failed step now says why: covered by a popup, button still disabled, or no matching element.",
    ],
  },
  {
    version: "1.3",
    date: "17 December 2026",
    title: "Help center, saved reports and fairer scores outside the EU",
    changes: [
      "A help center with guides to audits, the health score, findings, Consent Mode signals, journeys, alerts, bot protection, status pages, roles and billing.",
      "Ran a free audit before signing up? Open the report and save it to your workspace, so it's kept with your plan's history instead of expiring after 7 days.",
      "Stores that look like they sell outside the EU now get a \"Leaks for EU visitors\" label instead of \"Critical risk\", with a note explaining why.",
      "The Consent Mode decoder now reads the gcd letter m (denied by an update, with no default).",
      "Removed the Browser region setting from journeys: it never changed where the browser runs.",
    ],
  },
  {
    version: "1.2",
    date: "16 December 2026",
    title: "Teams, roles and agency branding",
    changes: [
      "Invite teammates by email, with roles built from 12 permissions. Agency and Scale can create custom roles.",
      "Hand workspace ownership to another member.",
      "Your agency's logo on client status pages and in the weekly digest.",
      "A 30-day health trend for every domain, on its page and on its status page.",
      "Annual billing: pay for 10 months, get 12.",
      "Domains and journeys paused by a downgrade resume when you upgrade again.",
      "The dashboard now fills the whole screen.",
    ],
  },
  {
    version: "1.1",
    date: "16 December 2026",
    title: "Incidents, alerts and self-service billing",
    changes: [
      "A failed check is re-run after about a minute; only a confirmed failure opens an incident and sends an alert.",
      "Incidents resolve themselves when a later run passes, with a \"Fixed\" alert.",
      "Journey and run pages, with Run now.",
      "Send a test alert to check your email and Slack setup.",
      "Manage your subscription, card and invoices from Billing.",
      "Let SignalGuard past bot protection with a secret header.",
    ],
  },
  {
    version: "1.0",
    date: "16 December 2026",
    title: "First release",
    changes: [
      "Free 3-state audits: Pre-Consent, Reject All and Accept All, for GA4, Google Ads, Meta Pixel and TikTok Pixel.",
      "Scheduled checkout and lead-form journeys, with AI-planned steps and calibration.",
      "Audits inside the dashboard, a weekly digest and client status pages.",
      "A deploy webhook to run every journey after a release (Agency and Scale).",
      "Free tools for Consent Mode v2, Meta Pixel leaks, Shopify tag health and Cookiebot blocking.",
    ],
  },
];
