import type { Metadata } from "next";
import { ContactLine, LegalPage } from "@/components/site/LegalPage";
import { LEGAL_ENTITY } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy Policy — SignalGuard",
  description: "What SignalGuard collects, why, who processes it and how long it's kept.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <p>
          SignalGuard checks other websites' tracking, so we try hard not to do more tracking of our own than we need. This policy explains what{" "}
          <strong>{LEGAL_ENTITY}</strong> collects when you use SignalGuard, why, and what you can do about it.
        </p>
      }
    >
      <section>
        <h2>What we collect</h2>
        <ul>
          <li>
            <strong>Account details:</strong> your email address, and your name and profile picture if you sign in with Google. We use them to sign you in and
            to send alerts and the weekly digest.
          </li>
          <li>
            <strong>Workspace content:</strong> the domains, journeys, schedules, alert settings and status pages you set up. Slack webhook URLs and firewall
            allowlisting secrets are stored encrypted.
          </li>
          <li>
            <strong>Audit and run results:</strong> the tracking requests, cookies and console messages our own automated browser observed on the sites you
            audit. These describe the audited website, not you.
          </li>
          <li>
            <strong>Free audit requests:</strong> to stop abuse we count audits per visitor using a salted one-way hash of the IP address. We don't store the
            IP address itself.
          </li>
          <li>
            <strong>Product usage events:</strong> a short list of milestones, such as a free audit finishing, a workspace being created, a domain being
            added, a journey being saved or a subscription starting, so we can see where people get stuck. They're recorded on our own server against the
            workspace, not against you, and hold no page contents, URLs or personal details. We keep them for 13 months.
          </li>
          <li>
            <strong>Billing:</strong> Paddle processes your payment details. We only receive your Paddle customer and subscription IDs, plan and payment
            status.
          </li>
        </ul>
      </section>

      <section>
        <h2>Cookies</h2>
        <p>
          SignalGuard sets only the cookies it needs to work: your sign-in session and the workspace you last opened. We don't use analytics or advertising
          cookies, and we don't embed third-party trackers on this site. The usage events above are recorded without cookies.
        </p>
      </section>

      <section>
        <h2>Who processes data for us</h2>
        <ul>
          <li><strong>Supabase</strong>: database and sign-in (EU, Frankfurt).</li>
          <li><strong>Vercel</strong>: hosting of the website and app.</li>
          <li><strong>Cloudflare</strong>: the automated browsers, job queues and storage of raw run results.</li>
          <li><strong>Paddle</strong>: checkout, invoicing and tax, as Merchant of Record.</li>
          <li><strong>Resend</strong>: delivery of sign-in, invitation, alert and digest emails.</li>
          <li>
            <strong>AI model provider</strong>: when a journey's page changes or an incident needs a fix ticket, page structure and failing-check details are
            sent to the language model we use. Your account details are never included.
          </li>
          <li><strong>Slack</strong>: only if you connect it, to post alerts to your channel.</li>
        </ul>
        <p className="mt-3">Some of these providers process data outside your country. Where required, transfers rely on standard contractual clauses.</p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <ul>
          <li>Free audit reports: 7 days, unless you save one to your workspace.</li>
          <li>Run history: 90 days on the Site plan and 180 days on Agency and Scale.</li>
          <li>Product usage events: 13 months.</li>
          <li>Account and workspace data: until you delete it or ask us to close your account.</li>
          <li>Billing records: as long as tax law requires (held by Paddle).</li>
        </ul>
      </section>

      <section>
        <h2>Your rights</h2>
        <p>
          You can ask for a copy of your data, ask us to correct or delete it, or object to how we use it. You can delete domains and their history yourself
          from the dashboard. For anything else, <ContactLine /> and we'll respond within 30 days. You can also complain to your local data protection
          authority.
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>If we change this policy in a way that matters, we'll email workspace owners before the change takes effect.</p>
      </section>
    </LegalPage>
  );
}
