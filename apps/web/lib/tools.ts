export interface ToolFaq {
  q: string;
  a: string;
}

export interface ToolPage {
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  headline: string;
  intro: string;
  checks: { label: string; detail: string }[];
  faqs: ToolFaq[];
}

export const TOOL_PAGES: ToolPage[] = [
  {
    slug: "ga4-consent-mode-v2-checker",
    title: "GA4 Consent Mode v2 Checker",
    metaTitle: "Free GA4 Consent Mode v2 Checker — Test gcs & gcd in 20 Seconds",
    metaDescription:
      "Check whether Google Consent Mode v2 is set up correctly on any site. We decode gcs and gcd parameters before consent, after Reject All, and after Accept All.",
    eyebrow: "Free Consent Mode v2 Test",
    headline: "Is Google Consent Mode v2 actually working on your site?",
    intro:
      "Paste a URL and we load it in three clean browsers: before consent, after Reject All and after Accept All. We capture every GA4 and Google Ads hit and decode the gcs and gcd consent signals to show whether the defaults and updates fire in the right order.",
    checks: [
      { label: "Default state before interaction", detail: "ad_storage, analytics_storage, ad_user_data and ad_personalization should start denied in regions that require consent." },
      { label: "Update after Reject All", detail: "Hits after rejection must keep denied signals (gcs=G100) and must not set marketing cookies." },
      { label: "Update after Accept All", detail: "The consent update must arrive (gcs=G111) before the page_view or conversion events that depend on it." },
      { label: "Missing default command", detail: "Unset slots in gcd mean Google never received a default, so conversion modeling quietly turns off." },
    ],
    faqs: [
      { q: "What do gcs=G100 and gcs=G111 mean?", a: "gcs reports ad_storage and analytics_storage. G100 means both are denied and G111 means both are granted. G101 and G110 mean only one of them is granted." },
      { q: "What is the gcd parameter?", a: "gcd encodes the default and update state of all four Consent Mode v2 signals as single letters. Google does not publish an official spec, so our decoding is diagnostic, based on observed behavior." },
      { q: "Do I need to install anything?", a: "No. The checker runs in an isolated browser on our side and only observes the network requests your page sends." },
      { q: "Why does Consent Mode v2 matter for ads?", a: "Since March 2024, Google Ads requires valid Consent Mode v2 signals for EEA traffic. Without them, remarketing and conversion modeling degrade and reported conversions drop." },
    ],
  },
  {
    slug: "meta-pixel-leak-scanner",
    title: "Meta Pixel Leak Scanner",
    metaTitle: "Free Meta Pixel Leak Scanner — Does Your Facebook Pixel Fire Before Consent?",
    metaDescription:
      "Find out whether your Meta (Facebook) Pixel fires before cookie consent or after Reject All, and check the event_id, value and currency parameters that CAPI deduplication needs.",
    eyebrow: "Free Meta Pixel Test",
    headline: "Does your Meta Pixel fire before anyone says yes?",
    intro:
      "We intercept every request to facebook.com/tr under three consent states. If the pixel fires on page load, or keeps firing after a visitor clicks Reject All, you will see the exact request and the cookie it set.",
    checks: [
      { label: "Pre-consent firing", detail: "Any PageView sent before interaction is flagged as a critical privacy leak." },
      { label: "Firing after Reject All", detail: "The pixel, plus _fbp and _fbc cookies, must stay silent after rejection." },
      { label: "Duplicate base pixels", detail: "Two pixel IDs, or the same ID initialised twice, inflate events and corrupt attribution." },
      { label: "CAPI deduplication readiness", detail: "Events without event_id cannot be deduplicated against the Conversions API, so reported ROAS is double-counted." },
    ],
    faqs: [
      { q: "Is it illegal for the Meta Pixel to fire before consent?", a: "Under GDPR and the ePrivacy Directive, loading marketing trackers before consent in the EU and UK is generally non-compliant. This tool reports technical behavior and is not legal advice." },
      { q: "What is event_id used for?", a: "Meta matches browser pixel events and server-side Conversions API events using event_id. If it is missing, the same purchase can be counted twice." },
      { q: "Can I scan a client's or prospect's site?", a: "Yes. Agencies often run the scanner on prospects and share the 7-day report link in their pitch." },
    ],
  },
  {
    slug: "shopify-tag-health-test",
    title: "Shopify Tag Health Test",
    metaTitle: "Free Shopify Tracking Test — GA4, Meta, Google Ads & TikTok Tag Health",
    metaDescription:
      "Test every tracking tag on a Shopify store in 20 seconds: GA4, Google Ads, Meta Pixel and TikTok, checked against Shopify's Customer Privacy banner and third-party CMPs.",
    eyebrow: "Free Shopify Tag Audit",
    headline: "Did the last theme or app update break your Shopify tracking?",
    intro:
      "Shopify theme edits, app installs and checkout extensibility changes silently break pixels every week. Paste your store URL to see which tags fire, which are missing, and whether they respect the Shopify Customer Privacy API.",
    checks: [
      { label: "Tag inventory", detail: "Detected GA4 measurement IDs, Google Ads conversion IDs, Meta Pixel IDs and TikTok pixel codes." },
      { label: "Shopify Customer Privacy banner", detail: "Clicks Decline and Accept on Shopify's native banner, or on Pandectes, Consentmo and other CMPs." },
      { label: "Duplicate tracking", detail: "Catches the common case where a native app integration and a hard-coded GTM tag both send events." },
      { label: "Health score", detail: "A 0–100 score with critical, warning and passing checks that you can share with your developer." },
    ],
    faqs: [
      { q: "Does this check checkout events?", a: "The free test checks your homepage or product page. Daily monitoring of Add to Cart and Checkout journeys is part of the paid plans." },
      { q: "Will it place test orders?", a: "No. Journeys stop at checkout initiation and never submit payment." },
      { q: "Does it work with Shopify Plus?", a: "Yes. It works on any public storefront, whatever the plan or theme." },
    ],
  },
  {
    slug: "cookiebot-breakage-auditor",
    title: "Cookiebot Breakage Auditor",
    metaTitle: "Free Cookiebot Test — Is Your Cookiebot Banner Actually Blocking Trackers?",
    metaDescription:
      "Check whether Cookiebot, OneTrust, Usercentrics or CookieYes really blocks GA4, Meta and TikTok until consent, and whether Accept All restores tracking.",
    eyebrow: "Free CMP Audit",
    headline: "Your cookie banner looks fine. Is it actually blocking anything?",
    intro:
      "We click Reject All and Accept All on your real banner (Cookiebot, OneTrust, Usercentrics, CookieYes, Complianz, Didomi and 19 more) and compare what fires in each state. A banner that rejects visually but lets pixels through is the most common leak we find.",
    checks: [
      { label: "Banner detection", detail: "Identifies which of the top 25 CMPs is installed and finds its Reject and Accept controls." },
      { label: "Blocking after Reject All", detail: "No marketing requests or cookies should appear once a visitor rejects." },
      { label: "Restore after Accept All", detail: "Tags must resume, and Consent Mode must receive an update, so accepting visitors are not lost from attribution." },
      { label: "Graceful no-banner result", detail: "If no banner is found, the report says so instead of guessing." },
    ],
    faqs: [
      { q: "Which consent platforms are supported?", a: "Cookiebot, OneTrust, Usercentrics, CookieYes, Complianz, Didomi, Quantcast, Iubenda, Shopify Privacy, Borlabs, CookieHub, Termly, Axeptio, Pandectes, Klaro and more." },
      { q: "Why would Cookiebot fail to block a tag?", a: "Usually because a tag is hard-coded outside GTM, lacks the right data-cookieconsent attribute, or a GTM trigger ignores consent state." },
      { q: "Which region do you test from?", a: "Audits run in Cloudflare's browser network rather than from a fixed country, and every result is scored against EU and UK consent rules. If your banner is only shown to visitors from certain countries, the report may say no banner was found." },
    ],
  },
];

export function getToolPage(slug: string): ToolPage | undefined {
  return TOOL_PAGES.find((t) => t.slug === slug);
}
