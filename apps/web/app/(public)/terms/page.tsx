import type { Metadata } from "next";
import { ContactLine, LegalPage } from "@/components/site/LegalPage";
import { LEGAL_ENTITY } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of Service — SignalGuard",
  description: "The terms that apply when you use SignalGuard's free audits and paid monitoring plans.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <p>
          These terms apply when you use SignalGuard, a service operated by <strong>{LEGAL_ENTITY}</strong> (“we”, “us”). By running an audit or creating an
          account you agree to them. If you use SignalGuard for a company or for clients, you accept these terms on their behalf.
        </p>
      }
    >
      <section>
        <h2>1. What SignalGuard does</h2>
        <p>
          SignalGuard opens websites in automated browsers, replays the steps you configure (for example product page, add to cart and checkout) and records
          the tracking requests the site sends, under three consent states: before consent, after “Reject All” and after “Accept All”. It reports what it
          observed and alerts you when your saved checks fail.
        </p>
        <p className="mt-3">
          Reports are technical observations of network traffic. They are not legal advice and don't certify that a website complies with any privacy law.
        </p>
      </section>

      <section>
        <h2>2. Sites you may monitor</h2>
        <ul>
          <li>Only add domains you own or are authorised to test, such as a client's store under your agency agreement.</li>
          <li>Free audits load a single public page the way any visitor would. Don't use them to load other people's sites at volume.</li>
          <li>Don't use SignalGuard to overload, scrape, probe for vulnerabilities in, or get around the security of any website.</li>
          <li>Journeys stop before payment. Don't configure a journey that submits payment details or places real orders.</li>
        </ul>
        <p className="mt-3">We limit how often audits and journeys run, and we may pause monitoring of a domain that is being misused.</p>
      </section>

      <section>
        <h2>3. Your account and workspace</h2>
        <p>
          You sign in with a link sent to your email or with Google. Keep access to that email secure: anyone who can read it can sign in. The workspace
          owner controls billing and settings and is responsible for the people they give access to.
        </p>
      </section>

      <section>
        <h2>4. Plans, payment and renewal</h2>
        <ul>
          <li>
            Our order process is conducted by our online reseller <strong>Paddle.com</strong>. Paddle is the Merchant of Record for all our orders and handles
            payment, invoices, sales tax and VAT, and refunds.
          </li>
          <li>Paid plans are billed monthly in advance and renew automatically until you cancel.</li>
          <li>You can cancel at any time from Billing → Manage subscription. Your plan stays active until the end of the period you've paid for.</li>
          <li>If a payment fails, monitoring continues for 72 hours and then pauses until the payment method is updated.</li>
          <li>We'll give at least 30 days' notice by email before changing the price of your plan.</li>
          <li>
            Refunds are covered in our <a href="/refunds">Refund Policy</a>.
          </li>
        </ul>
      </section>

      <section>
        <h2>5. Free audits and shared links</h2>
        <p>
          Free audit reports get a public link so they can be shared. Anyone with the link can open the report until it expires, 7 days after the audit.
          Client status pages you publish are public too, unless you protect them with a passcode.
        </p>
      </section>

      <section>
        <h2>6. Your data</h2>
        <p>
          You own the content you add (domains, journeys, settings) and the results of your runs. We use it only to provide the service, as described in our{" "}
          <a href="/privacy">Privacy Policy</a>. Run history is kept for the retention period of your plan and then deleted.
        </p>
      </section>

      <section>
        <h2>7. Availability</h2>
        <p>
          We work to keep monitoring running around the clock, but the service is provided “as is”. Runs can be delayed or blocked by things outside our
          control, including your site's firewall, third-party outages and browser capacity. A missed or delayed run is not a breach of these terms.
        </p>
      </section>

      <section>
        <h2>8. Liability</h2>
        <p>
          To the extent the law allows, we aren't liable for indirect or consequential losses, such as lost revenue, lost ad spend or regulatory fines, and
          our total liability for any claim is limited to the fees you paid us in the 12 months before the claim. Nothing in these terms limits liability that
          can't be limited by law.
        </p>
      </section>

      <section>
        <h2>9. Ending the agreement</h2>
        <p>
          You can stop using SignalGuard and delete your domains at any time. We may suspend or close accounts that break these terms. When a workspace is
          closed, its data is deleted within 30 days.
        </p>
      </section>

      <section>
        <h2>10. Changes</h2>
        <p>
          If we change these terms in a way that matters, we'll email workspace owners at least 14 days before the change takes effect. These terms are
          governed by the laws of the country where {LEGAL_ENTITY} is established.
        </p>
      </section>

      <section>
        <h2>11. Contact</h2>
        <p>
          Questions about these terms? <ContactLine />.
        </p>
      </section>
    </LegalPage>
  );
}
