import type { ReactNode } from "react";

/**
 * Help center articles. Every statement here is checked against the code it
 * describes (scoring, plans, alerts, roles); update the article when the code changes.
 */
export interface HelpArticle {
  slug: string;
  title: string;
  summary: string;
  group: HelpGroup;
  body: ReactNode;
}

export type HelpGroup = "Audits" | "Monitoring" | "Workspace & billing";

export const HELP_GROUPS: HelpGroup[] = ["Audits", "Monitoring", "Workspace & billing"];

export const HELP_UPDATED = "17 December 2026";

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: "how-a-3-state-audit-works",
    title: "How a 3-state audit works",
    summary: "What SignalGuard's browser does in Pre-Consent, Reject All and Accept All, and what it records.",
    group: "Audits",
    body: (
      <>
        <p>
          An audit opens your page in a real Chromium browser three times. Each visit starts a fresh session with no cookies, so one visit can't affect
          the next.
        </p>
        <ol>
          <li>
            <strong>Pre-Consent:</strong> the page loads and SignalGuard waits without touching the cookie banner. Anything an ad platform receives here
            was sent before the visitor made a choice.
          </li>
          <li>
            <strong>Reject All:</strong> SignalGuard finds the banner, clicks its reject button and watches what fires next.
          </li>
          <li>
            <strong>Accept All:</strong> the same, clicking accept. This is where your tags should fire, once each.
          </li>
        </ol>
        <h2>What it records</h2>
        <p>
          Requests to <strong>GA4, Google Ads, Meta Pixel and TikTok Pixel</strong>: the event names, tag IDs, Google Consent Mode signals and parameters
          such as value and currency, plus the cookies each visit sets. Personal data such as email addresses and phone numbers is redacted from
          captured requests before anything is stored.
        </p>
        <h2>Cookie banners it recognises</h2>
        <p>
          SignalGuard knows the reject and accept buttons of 25 consent platforms, including OneTrust, Cookiebot, Usercentrics, CookieYes, Didomi,
          Complianz, Iubenda, Osano, TrustArc, Termly and Shopify's own customer privacy banner.
        </p>
        <h2>When a visit can't finish</h2>
        <ul>
          <li>
            <strong>No banner found:</strong> the Reject All and Accept All visits stop there, because there's nothing to click. If ad pixels fired anyway,
            that's a finding in itself.
          </li>
          <li>
            <strong>Couldn't click the banner:</strong> a banner was found but its button didn't respond.
          </li>
          <li>
            <strong>Blocked by bot protection:</strong> your firewall stopped the browser, so the audit ends after the first visit. On a paid plan you can
            allow SignalGuard through; see <a href="/help/bot-protection-allowlisting">Letting SignalGuard past bot protection</a>.
          </li>
        </ul>
        <h2>Where the browser runs</h2>
        <p>
          Audits run in Cloudflare's browser network, not from a fixed country. Some stores show their banner only to visitors from certain countries.
          If the browser isn't in one of them, the report says no banner was found even though those visitors see one.
        </p>
        <h2>Limits and how long reports last</h2>
        <ul>
          <li>Free audits need no account: 5 per hour per visitor, and the report link lasts 7 days.</li>
          <li>
            Signed in, you can run 30 audits an hour from the dashboard's <strong>Audit</strong> page. Those reports are kept as long as your plan keeps run
            history.
          </li>
          <li>
            Ran a free audit before signing in? Open the report and choose <strong>Save to workspace</strong> to keep it.
          </li>
        </ul>
      </>
    ),
  },
  {
    slug: "reading-the-health-score",
    title: "Reading the health score",
    summary: "How the 0–100 score is calculated, what the bands mean and why some stores get an EU label.",
    group: "Audits",
    body: (
      <>
        <p>Every audit starts at 100 and loses points for each problem it finds. The score never goes below 0.</p>
        <table>
          <thead>
            <tr>
              <th>Problem</th>
              <th>Points</th>
              <th>Most it can cost</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>A platform receives data before consent</td>
              <td>−35 per platform</td>
              <td>−70</td>
            </tr>
            <tr>
              <td>A platform still receives data after Reject All</td>
              <td>−30 per platform</td>
              <td>−60</td>
            </tr>
            <tr>
              <td>Google Consent Mode v2 is misconfigured</td>
              <td>−20</td>
              <td>−20</td>
            </tr>
            <tr>
              <td>The same tag fires the same event twice on one page load</td>
              <td>−15 per tag</td>
              <td>−30</td>
            </tr>
            <tr>
              <td>A Meta conversion event has no event ID</td>
              <td>−10</td>
              <td>−10</td>
            </tr>
            <tr>
              <td>Ad pixels fire and no cookie banner was found</td>
              <td>−10</td>
              <td>−10</td>
            </tr>
          </tbody>
        </table>
        <h2>What counts as a leak</h2>
        <p>
          For <strong>Meta Pixel, TikTok Pixel and Google Ads</strong>, any request before consent or after Reject All counts. <strong>GA4</strong> is
          treated differently: with Consent Mode, Google sends cookieless pings while consent is denied, which is allowed. GA4 only counts as a leak when
          its signals say consent was granted.
        </p>
        <h2>Bands</h2>
        <ul>
          <li><strong>90–100, Healthy:</strong> nothing serious found.</li>
          <li><strong>60–89, Warning:</strong> fix these, but nothing is badly broken.</li>
          <li><strong>0–59, Critical risk:</strong> data is reaching ad platforms without consent, or tracking is badly broken.</li>
        </ul>
        <h2>Stores that sell outside the EU</h2>
        <p>
          Consent laws such as GDPR protect visitors in the EU, the EEA and the UK. When a store looks like it sells outside the EU, judged from its domain
          (for example <code>.pk</code> or <code>.com.au</code>) or the currency of its prices, a low score is labelled <strong>Leaks for EU visitors</strong>{" "}
          instead of Critical risk. The findings are the same; they matter for the EU visitors such a store gets.
        </p>
      </>
    ),
  },
  {
    slug: "what-each-finding-means",
    title: "What each finding means",
    summary: "The problems audits and monitored journeys report, and what to do about each.",
    group: "Audits",
    body: (
      <>
        <p>
          Audits and monitored journeys report the same kinds of problems. On a journey, each one opens an incident with a fix ticket you can copy to
          your developer.
        </p>
        <h2>Pre-consent leak</h2>
        <p>
          An ad platform received data before the visitor chose. Usually a tag is set to fire on page load instead of waiting for consent. In Google Tag
          Manager, add a consent check or a consent-based trigger to that tag.
        </p>
        <h2>Fires after Reject All</h2>
        <p>
          A platform kept receiving data after the visitor rejected. Often the tag isn't linked to the banner at all, or it's hard-coded in the theme
          rather than loaded through your tag manager.
        </p>
        <h2>Consent Mode error</h2>
        <p>
          Google tags sent no consent signals at all, or never switched to granted after Accept All. Check that your banner sets Consent Mode defaults
          before Google's tags load and updates them when the visitor chooses. See{" "}
          <a href="/help/consent-mode-v2-signals">Consent Mode v2 signals</a>.
        </p>
        <h2>Duplicate firing</h2>
        <p>
          The same event fired more than once for one action, which inflates conversions and wastes ad spend. A common cause is a pixel installed twice,
          for example by an app and by hand.
        </p>
        <h2>Missing event</h2>
        <p>A journey step didn't fire an event you locked as required, such as AddToCart. A theme or checkout change often removes the trigger.</p>
        <h2>Dropped parameter</h2>
        <p>
          An event fired but lost a parameter you locked, such as value (must be a number above 0), currency (a three-letter code such as EUR) or
          event_id.
        </p>
        <h2>Missing Meta event ID</h2>
        <p>
          A Meta conversion event (ViewContent, AddToCart, InitiateCheckout, Purchase, Lead or CompleteRegistration) fired without an event ID. Meta then
          can't match it with the same event from the Conversions API, so it may count twice.
        </p>
        <h2>No cookie banner with ad tags</h2>
        <p>
          Ad pixels fired and SignalGuard found no banner. Either the site has none, or it's one SignalGuard doesn't recognise or isn't shown to its
          browser; see <a href="/help/how-a-3-state-audit-works">How a 3-state audit works</a>.
        </p>
      </>
    ),
  },
  {
    slug: "consent-mode-v2-signals",
    title: "Consent Mode v2 signals (gcs and gcd)",
    summary: "How to read the consent codes Google tags send, and what healthy looks like.",
    group: "Audits",
    body: (
      <>
        <p>
          Google tags send the visitor's consent state with every hit in two parameters: <code>gcs</code>, the older two-signal code, and <code>gcd</code>,
          which covers all four Consent Mode v2 signals.
        </p>
        <h2>gcs</h2>
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>ad_storage</th>
              <th>analytics_storage</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><code>G100</code></td><td>denied</td><td>denied</td></tr>
            <tr><td><code>G101</code></td><td>denied</td><td>granted</td></tr>
            <tr><td><code>G110</code></td><td>granted</td><td>denied</td></tr>
            <tr><td><code>G111</code></td><td>granted</td><td>granted</td></tr>
          </tbody>
        </table>
        <h2>gcd</h2>
        <p>
          A value such as <code>11p1p1p1p5</code> holds four letters. In order they describe ad_storage, analytics_storage, ad_user_data and
          ad_personalization.
        </p>
        <table>
          <thead>
            <tr>
              <th>Letter</th>
              <th>Meaning</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><code>l</code></td><td>Not set</td></tr>
            <tr><td><code>p</code></td><td>Denied by default</td></tr>
            <tr><td><code>q</code></td><td>Denied by default and by an update</td></tr>
            <tr><td><code>m</code></td><td>Denied by an update, with no default</td></tr>
            <tr><td><code>t</code></td><td>Granted by default</td></tr>
            <tr><td><code>r</code></td><td>Denied by default, then granted by an update</td></tr>
            <tr><td><code>n</code></td><td>Granted by an update, with no default</td></tr>
            <tr><td><code>v</code></td><td>Granted by default and by an update</td></tr>
            <tr><td><code>u</code></td><td>Granted by default, then denied by an update</td></tr>
          </tbody>
        </table>
        <h2>What healthy looks like</h2>
        <ul>
          <li>Pre-Consent: every signal is <code>p</code>, denied by default.</li>
          <li>After Reject All: still denied, usually <code>q</code>.</li>
          <li>After Accept All: granted, usually <code>r</code>.</li>
        </ul>
        <h2>What SignalGuard flags</h2>
        <ul>
          <li>All four signals are <code>l</code>: no defaults were set, so Google can't tell what the visitor chose.</li>
          <li>After Accept All, Google tags never switch to granted.</li>
          <li>GA4 reports consent as granted before the visitor chose. That counts as a pre-consent leak.</li>
        </ul>
      </>
    ),
  },
  {
    slug: "monitoring-a-checkout-journey",
    title: "Monitoring a checkout with a journey",
    summary: "Build a journey, calibrate it, lock the checks that matter and keep it running on a schedule.",
    group: "Monitoring",
    body: (
      <>
        <p>
          A journey is a short list of steps, up to 6, written in plain English. SignalGuard repeats them in a real browser on a schedule and checks which
          events fire at each step.
        </p>
        <h2>Build one</h2>
        <ol>
          <li>
            Open a domain and choose <strong>New journey</strong>.
          </li>
          <li>
            Choose <strong>Scan site &amp; plan journey</strong> to let SignalGuard read your homepage and a product page and propose a checkout journey
            and a lead-form journey. Or start from a template, or write your own steps. If the scan picks the wrong product, paste an in-stock product
            page into <strong>Start from a product page</strong> and scan again. If it can&apos;t plan a checkout, it lists the product pages it read:
            choose <strong>Scan from here</strong>, or <strong>Calibrate checkout here</strong> to run the built-in checkout steps on that page.
          </li>
          <li>
            Run <strong>calibration</strong>. It goes through the steps once and shows the element it picked for each step, how sure it was, and every event
            that fired. Anything that fired before consent is flagged in red.
          </li>
          <li>Tick the checks you want on every run, for example "Step 2 must fire Meta AddToCart with value and currency", then save.</li>
        </ol>
        <h2>Built-in steps</h2>
        <p>
          Checkout journeys use five built-in steps. Write them exactly like this and SignalGuard finds the right element afresh on every run, in any
          language and on any store platform, with no selector to maintain:
        </p>
        <ul>
          <li>
            <strong>Accept the cookie banner</strong>: clicks the banner's accept button, if a banner shows.
          </li>
          <li>
            <strong>Select the first available size</strong> (or colour, shade…): picks the first in-stock option. When a product needs two choices, such
            as waist and length, it picks both. Dropdown pickers are opened first.
          </li>
          <li>
            <strong>Add the product to the cart</strong>: clicks the product's own Add to cart button and checks that the product reached the cart.
          </li>
          <li>
            <strong>Go to the cart</strong>: opens the cart page, or the cart drawer on stores that use one.
          </li>
          <li>
            <strong>Go to checkout</strong>: clicks the cart's checkout button and stops on the first checkout page. If the store asks for a sign-in, it
            continues as a guest; if it asks for a ZIP or postal code first, it enters a sample code for the store's country. If the store only
            allows checkout after a sign-in or registration, the journey ends there, because journeys never sign in.
          </li>
        </ul>
        <h2>Tips</h2>
        <ul>
          <li>Start with the cookie-banner click, so later steps run with consent.</li>
          <li>Point the journey at a product that stays in stock.</li>
          <li>Journeys stop before payment. Don't write steps that pay or place an order.</li>
          <li>If a button moves or is renamed, SignalGuard tries to find it again and notes the repair on the run.</li>
          <li>Read the Good to know list after calibration: it says what SignalGuard worked around on the store, such as a covered checkout button it clicked directly.</li>
          <li>
            If calibration stops on a checkout step, choose <strong>Try another product</strong> (a sold-out or bundle product is the usual cause) or{" "}
            <strong>Use the built-in checkout steps</strong> if you wrote your own wording.
          </li>
        </ul>
        <h2>Schedules and limits</h2>
        <ul>
          <li>Schedules are in UTC: daily around 06:00, every 12 hours or every 6 hours.</li>
          <li>Active journeys per plan: 3 on Site, 30 on Agency and 100 on Scale.</li>
          <li>
            <strong>Run now</strong> starts an extra run: up to 20 a day per workspace, and one at a time per journey.
          </li>
          <li>Site scans are limited to 10 an hour per workspace, and calibrations to 20 an hour.</li>
        </ul>
        <h2>Run after every deploy</h2>
        <p>
          On Agency and Scale, generate a deploy token on the domain's page and call it from your deploy pipeline. Every active journey on that domain then
          runs straight away:
        </p>
        <pre>
          <code>{`curl -X POST https://<your SignalGuard address>/api/v1/webhooks/trigger/<domain id> \\
  -H "Authorization: Bearer sg_wh_..."`}</code>
        </pre>
        <p>A domain can be triggered once every 10 minutes and up to 10 times in 24 hours.</p>
      </>
    ),
  },
  {
    slug: "alerts-retries-and-the-digest",
    title: "Alerts, retries and the weekly digest",
    summary: "When SignalGuard alerts you, how it avoids false alarms, and what the weekly digest contains.",
    group: "Monitoring",
    body: (
      <>
        <h2>Retries before alerts</h2>
        <p>
          When a run fails a locked check, SignalGuard runs it again about a minute later in a clean session. If the retry passes, the failure is recorded
          as a one-off and nobody is alerted. If it fails again, an incident opens and alerts go out.
        </p>
        <h2>Where alerts go</h2>
        <ul>
          <li>
            <strong>Email</strong> to every member of the workspace. Anyone with the "Manage alerts" permission can turn email alerts off in Settings.
          </li>
          <li>
            <strong>Slack</strong>, if you add an incoming webhook in Settings. Use <strong>Send test alert</strong> to check it.
          </li>
        </ul>
        <h2>One incident per problem</h2>
        <p>
          If the same problem keeps failing, SignalGuard updates the open incident instead of opening new ones, and reminds you at most once a day. From an
          incident you can resolve it, mute it for 7 days or reopen it. Muted incidents don't send alerts.
        </p>
        <h2>Fixed automatically</h2>
        <p>When a later run passes, the incident resolves by itself and SignalGuard sends a "Fixed" alert.</p>
        <h2>The weekly digest</h2>
        <p>
          Once a week SignalGuard emails a summary: funnels checked, runs, open leaks and incidents resolved. Choose the day, hour and time zone in Settings;
          the default is Monday at 08:00.
        </p>
      </>
    ),
  },
  {
    slug: "bot-protection-allowlisting",
    title: "Letting SignalGuard past bot protection",
    summary: "Fix runs blocked by Cloudflare, Akamai or another firewall with a secret header.",
    group: "Monitoring",
    body: (
      <>
        <p>
          Firewalls and bot protection can block automated browsers, including SignalGuard's. A blocked run says so, and it doesn't change the domain's
          health score.
          On a paid plan you can let SignalGuard through without opening your site to other bots.
        </p>
        <h2>Set it up</h2>
        <ol>
          <li>
            Open the domain and find <strong>Bot protection</strong>.
          </li>
          <li>
            Generate a secret. SignalGuard sends it in an <code>X-SignalGuard-Key</code> header on every request to that domain. It's shown only once, so
            copy it.
          </li>
          <li>Add an allow rule for that header in your firewall, as below.</li>
        </ol>
        <h2>Cloudflare</h2>
        <ol>
          <li>Open the site in Cloudflare, then Security → WAF → Custom rules → Create rule.</li>
          <li>
            Choose Edit expression and paste the rule from the domain page. It looks like{" "}
            <code>{`(any(http.request.headers["x-signalguard-key"][*] eq "YOUR-SECRET"))`}</code>.
          </li>
          <li>Set the action to Skip, tick every option it offers, then deploy.</li>
        </ol>
        <p>
          Cloudflare's free Bot Fight Mode can't be skipped by a rule. If it's on and runs stay blocked, turn it off for that site.
        </p>
        <h2>Other firewalls</h2>
        <p>
          On Akamai, Imperva, Sucuri, AWS WAF and others, allow requests whose <code>X-SignalGuard-Key</code> header equals your secret. If a firewall can
          only match the User-Agent, allow the <code>SignalGuardMonitor/1.0</code> token shown on the domain page. That's weaker, because anyone can copy a
          User-Agent.
        </p>
        <h2>Shopify</h2>
        <p>Shopify's own bot protection has no setting for merchants. Most Shopify storefronts don't challenge SignalGuard.</p>
      </>
    ),
  },
  {
    slug: "client-status-pages",
    title: "Client status pages",
    summary: "Share a live, branded health page for a client's domain, with an optional passcode.",
    group: "Monitoring",
    body: (
      <>
        <p>
          On Agency and Scale, each domain can have a public status page for your client. It shows the domain's current health score, when it was last
          verified, its monitored journeys and a 30-day health trend.
        </p>
        <h2>Turn it on</h2>
        <ol>
          <li>
            Open the domain and tick <strong>Public client status page</strong>.
          </li>
          <li>
            Pick a page slug. The page lives at <code>/status/your-workspace/slug</code>.
          </li>
          <li>Optionally set a 6-digit passcode. Visitors then need it to open the page.</li>
        </ol>
        <h2>Your branding</h2>
        <p>
          Upload your agency's logo in Settings. It appears on your status pages and in the weekly digest. Each page keeps a small SignalGuard credit at
          the bottom.
        </p>
      </>
    ),
  },
  {
    slug: "team-roles-and-permissions",
    title: "Team roles and permissions",
    summary: "Invite teammates, use the built-in roles or create your own from 12 permissions.",
    group: "Workspace & billing",
    body: (
      <>
        <h2>Inviting people</h2>
        <p>
          On the <strong>Team</strong> page, anyone with the "Invite people" permission can invite by email. Each invite link works once, lasts 7 days and
          only for the address it was sent to. Seats per plan: 1 on Site, 5 on Agency and 15 on Scale.
        </p>
        <h2>Built-in roles</h2>
        <ul>
          <li>
            <strong>Owner:</strong> one per workspace, with every permission. The owner can hand ownership to another member.
          </li>
          <li>
            <strong>Admin:</strong> everything except billing.
          </li>
          <li>
            <strong>Member:</strong> manages domains, journeys, runs, incidents and status pages.
          </li>
          <li>
            <strong>Viewer:</strong> sees everything and changes nothing.
          </li>
        </ul>
        <h2>Custom roles</h2>
        <p>On Agency and Scale you can create your own roles under Team → Roles &amp; permissions, from these permissions:</p>
        <ul>
          <li>Add and configure domains; delete domains</li>
          <li>Build and edit journeys; run journeys and audits</li>
          <li>Manage incidents; manage status pages; manage alerts</li>
          <li>Manage workspace settings; manage billing</li>
          <li>Invite people; manage team members; manage roles</li>
        </ul>
        <p>
          Nobody can create a role, assign one or invite someone with more access than they have themselves. Pages hide or explain the actions a role
          can't take, and the database enforces the same rules.
        </p>
      </>
    ),
  },
  {
    slug: "plans-and-billing",
    title: "Plans and billing",
    summary: "What each plan includes, annual billing, changing plans, refunds and failed payments.",
    group: "Workspace & billing",
    body: (
      <>
        <table>
          <thead>
            <tr>
              <th></th>
              <th>Site</th>
              <th>Agency</th>
              <th>Scale</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>Monthly price</td><td>$39</td><td>$99</td><td>$199</td></tr>
            <tr><td>Domains</td><td>1</td><td>10</td><td>30</td></tr>
            <tr><td>Active journeys</td><td>3</td><td>30</td><td>100</td></tr>
            <tr><td>Seats</td><td>1</td><td>5</td><td>15</td></tr>
            <tr><td>Run history</td><td>90 days</td><td>180 days</td><td>180 days</td></tr>
            <tr><td>Status pages, deploy webhook, custom roles</td><td>No</td><td>Yes</td><td>Yes</td></tr>
          </tbody>
        </table>
        <p>
          The free plan includes the homepage audit and the free tools, but no monitored domains. Annual billing costs 10 times the monthly price, so two
          months are free.
        </p>
        <h2>Paying and invoices</h2>
        <p>
          Paddle handles checkout, invoices and sales tax as Merchant of Record, so your invoice comes from Paddle. Owners, and anyone with the "Manage
          billing" permission, can update the card, download invoices or cancel under Billing → <strong>Manage subscription</strong>.
        </p>
        <h2>Changing plans</h2>
        <p>
          Upgrades and downgrades are prorated. After a downgrade, domains and journeys over the new limits pause. Upgrade again and they resume, oldest
          first; anything you paused yourself stays paused.
        </p>
        <h2>Cancelling and refunds</h2>
        <p>
          When you cancel, your plan stays active until the end of the period you've paid for. Your first payment can be refunded in full within 14 days;
          see the <a href="/refunds">Refund Policy</a>.
        </p>
        <h2>Failed payments</h2>
        <p>If a payment fails, update your card under Manage subscription. After 72 hours without payment, monitoring pauses until billing is updated.</p>
      </>
    ),
  },
];

export function findHelpArticle(slug: string): HelpArticle | undefined {
  return HELP_ARTICLES.find((a) => a.slug === slug);
}
