import type { Page } from "playwright";

export interface CmpDefinition {
  name: string;
  iframeSelector?: string;
  container: string;
  acceptSelectors: string[];
  rejectSelectors: string[];
}

export const TOP_25_CMP_REGISTRY: CmpDefinition[] = [
  {
    name: "Cookiebot",
    container: "#CybotCookiebotDialog",
    acceptSelectors: ["#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll", "#CybotCookiebotDialogBodyButtonAccept"],
    rejectSelectors: ["#CybotCookiebotDialogBodyButtonDecline", "#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll"],
  },
  {
    name: "OneTrust",
    container: "#onetrust-banner-sdk",
    acceptSelectors: ["#onetrust-accept-btn-handler"],
    rejectSelectors: ["#onetrust-reject-all-handler"],
  },
  {
    name: "Usercentrics",
    container: "#usercentrics-root",
    acceptSelectors: ['button[data-testid="uc-accept-all-button"]'],
    rejectSelectors: ['button[data-testid="uc-deny-all-button"]'],
  },
  {
    name: "CookieYes",
    container: ".cky-consent-container",
    acceptSelectors: [".cky-btn-accept", 'button[data-cky-tag="accept-button"]'],
    rejectSelectors: [".cky-btn-reject", 'button[data-cky-tag="reject-button"]'],
  },
  {
    name: "Complianz",
    container: ".cmplz-cookiebanner",
    acceptSelectors: ["button.cmplz-accept"],
    rejectSelectors: ["button.cmplz-deny"],
  },
  {
    name: "Didomi",
    container: "#didomi-notice",
    acceptSelectors: ["#didomi-notice-agree-button"],
    rejectSelectors: ["#didomi-notice-disagree-button", ".didomi-continue-without-agreeing"],
  },
  {
    name: "Quantcast Choice",
    container: ".qc-cmp2-container",
    acceptSelectors: ['button[mode="primary"]'],
    rejectSelectors: ['button[mode="secondary"]'],
  },
  {
    name: "Iubenda",
    container: "#iubenda-cs-banner",
    acceptSelectors: [".iubenda-cs-accept-btn"],
    rejectSelectors: [".iubenda-cs-reject-btn"],
  },
  {
    name: "Shopify Customer Privacy",
    container: "#shopify-pc__banner",
    acceptSelectors: ["#shopify-pc__banner__btn-accept"],
    rejectSelectors: ["#shopify-pc__banner__btn-decline"],
  },
  {
    name: "Borlabs Cookie",
    container: "#BorlabsCookieBox",
    acceptSelectors: ['a[data-cookie-accept-all]', "button.brlbs-btn-accept-all"],
    rejectSelectors: ['a[data-cookie-refuse]', "button.brlbs-btn-refuse-all"],
  },
  {
    name: "CookieHub",
    container: ".ch2-dialog",
    acceptSelectors: [".ch2-allow-all-btn"],
    rejectSelectors: [".ch2-deny-all-btn"],
  },
  {
    name: "Termly",
    container: '[data-tid="banner"]',
    acceptSelectors: ['button[data-tid="banner-accept"]'],
    rejectSelectors: ['button[data-tid="banner-decline"]'],
  },
  {
    name: "Axeptio",
    container: "#axeptio_overlay",
    acceptSelectors: ["#axeptio_btn_acceptAll"],
    rejectSelectors: ["#axeptio_btn_dismiss"],
  },
  {
    name: "Pandectes",
    container: ".cc-window",
    acceptSelectors: [".cc-allow", ".pd-cp-ui-accept-all"],
    rejectSelectors: [".cc-deny", ".pd-cp-ui-reject-all"],
  },
  {
    name: "Klaro",
    container: ".klaro .cookie-notice",
    acceptSelectors: [".cm-btn-accept-all", ".cm-btn-success"],
    rejectSelectors: [".cn-decline"],
  },
  {
    name: "Osano",
    container: ".osano-cm-window",
    acceptSelectors: [".osano-cm-accept-all"],
    rejectSelectors: [".osano-cm-denyAll"],
  },
  {
    name: "TrustArc",
    iframeSelector: 'iframe[id^="pop-frame"]',
    container: ".mainContent",
    acceptSelectors: ["a.call", ".acceptAllButtonLower"],
    rejectSelectors: ["a.rejectAll", ".rejectAllButtonLower"],
  },
  {
    name: "Ketch",
    container: "#lanyard_root",
    acceptSelectors: ['button[aria-label*="Accept" i]'],
    rejectSelectors: ['button[aria-label*="Reject" i]'],
  },
  {
    name: "Sourcepoint",
    iframeSelector: 'iframe[id^="sp_message_iframe"]',
    container: ".message-container",
    acceptSelectors: ['button[title*="Accept" i]', "button.sp_choice_type_11"],
    rejectSelectors: ['button[title*="Reject" i]', "button.sp_choice_type_13"],
  },
  {
    name: "CookieFirst",
    container: ".cookiefirst-root",
    acceptSelectors: ['button[data-cf-action="accept"]'],
    rejectSelectors: ['button[data-cf-action="reject"]'],
  },
  {
    name: "CookieScript",
    container: "#cookiescript_injected",
    acceptSelectors: ["#cookiescript_accept"],
    rejectSelectors: ["#cookiescript_reject"],
  },
  {
    name: "Clym",
    container: "#clym-privacy-widget",
    acceptSelectors: [".clym-accept-all"],
    rejectSelectors: [".clym-reject-all"],
  },
  {
    name: "Enzuzo",
    container: ".ez-cookie-banner",
    acceptSelectors: [".ez-btn-accept"],
    rejectSelectors: [".ez-btn-decline"],
  },
  {
    name: "Consentmo",
    container: ".cc-window, #isense-gdpr-banner",
    acceptSelectors: [".cc-btn.cc-allow", ".btn-accept-all"],
    rejectSelectors: [".cc-btn.cc-deny", ".btn-reject-all"],
  },
  {
    name: "Real Cookie Banner",
    container: ".rcb-banner",
    acceptSelectors: ['a[data-gtm-action="accept-all"]', ".rcb-btn-accept-all"],
    rejectSelectors: ['a[data-gtm-action="accept-essentials"]', ".rcb-btn-essential"],
  },
];

const ACCEPT_HEURISTIC =
  /^(accept all|allow all|accept cookies|i agree|agree|accept|alle akzeptieren|tout accepter|aceptar todo)$/i;
const REJECT_HEURISTIC =
  /^(reject all|decline all|deny all|reject|decline|only necessary|necessary only|continue without accepting|alle ablehnen|tout refuser|rechazar todo)$/i;

export async function detectAndClickCmp(
  page: Page,
  action: "accept" | "reject" | "detect_only"
): Promise<{ detected: string | null; clicked: boolean }> {
  // Tier 1: Exact Top-25 Registry Match (4,000ms budget)
  for (const cmp of TOP_25_CMP_REGISTRY) {
    try {
      const scope = cmp.iframeSelector ? page.frameLocator(cmp.iframeSelector) : page;
      const containerVisible = await scope
        .locator(cmp.container)
        .first()
        .isVisible({ timeout: 150 })
        .catch(() => false);

      if (!containerVisible) continue;
      if (action === "detect_only") {
        return { detected: cmp.name, clicked: false };
      }

      const selectors = action === "accept" ? cmp.acceptSelectors : cmp.rejectSelectors;
      for (const sel of selectors) {
        const btn = scope.locator(sel).first();
        if (await btn.isVisible({ timeout: 400 }).catch(() => false)) {
          await btn.click({ timeout: 2000 });
          return { detected: cmp.name, clicked: true };
        }
      }
      return { detected: cmp.name, clicked: false };
    } catch {
      continue;
    }
  }

  // Tier 2: Semantic Heuristic Fallback inside visible cookie/consent dialogs
  const dialogSelectors = [
    '[role="dialog"]',
    '[aria-label*="cookie" i]',
    '[aria-label*="consent" i]',
    '[id*="cookie" i]',
    '[id*="consent" i]',
    '[class*="cookie-banner" i]',
  ];

  const regex = action === "accept" ? ACCEPT_HEURISTIC : REJECT_HEURISTIC;

  for (const containerSel of dialogSelectors) {
    const container = page.locator(containerSel).first();
    if (!(await container.isVisible({ timeout: 200 }).catch(() => false))) continue;

    if (action === "detect_only") {
      return { detected: "Custom CMP (Heuristic)", clicked: false };
    }

    const buttons = container.locator('button, a[role="button"]');
    const count = Math.min(await buttons.count().catch(() => 0), 12);
    for (let i = 0; i < count; i++) {
      const btn = buttons.nth(i);
      const text = ((await btn.innerText().catch(() => "")) || "").trim();
      if (regex.test(text) && (await btn.isVisible().catch(() => false))) {
        await btn.click({ timeout: 2000 });
        return { detected: "Custom CMP (Heuristic)", clicked: true };
      }
    }
    return { detected: "Custom CMP (Heuristic)", clicked: false };
  }

  return { detected: null, clicked: false };
}
