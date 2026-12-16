import type { Metadata } from "next";
import { ContactLine, LegalPage } from "@/components/site/LegalPage";

export const metadata: Metadata = {
  title: "Refund Policy — SignalGuard",
  description: "How cancellations and refunds work for SignalGuard subscriptions.",
};

export default function RefundsPage() {
  return (
    <LegalPage
      title="Refund Policy"
      intro={
        <p>
          Payments for SignalGuard are processed by <strong>Paddle</strong>, our Merchant of Record, so refunds are issued by Paddle to your original payment
          method.
        </p>
      }
    >
      <section>
        <h2>Cancel any time</h2>
        <p>
          You can cancel from Billing → Manage subscription, or with the link in any Paddle receipt. Your plan stays active until the end of the period you've
          already paid for, and you won't be charged again.
        </p>
      </section>

      <section>
        <h2>14-day refund on your first payment</h2>
        <p>
          If SignalGuard isn't right for you, ask within 14 days of your first payment for a new subscription and we'll refund it in full, no questions asked.
        </p>
      </section>

      <section>
        <h2>Other refunds</h2>
        <ul>
          <li>Renewals and partial months aren't refunded, but cancelling stops the next charge.</li>
          <li>
            If you were charged after cancelling, charged twice, or monitoring didn't work for a period because of a fault on our side, tell us within 30 days
            and we'll refund the affected charge.
          </li>
          <li>Statutory rights you have as a consumer in your country aren't affected by this policy.</li>
        </ul>
      </section>

      <section>
        <h2>How to ask</h2>
        <p>
          <ContactLine /> with the email address on your account and the date of the charge. You can also contact Paddle directly through{" "}
          <a href="https://paddle.net" rel="noopener noreferrer" target="_blank">paddle.net</a>.
        </p>
      </section>
    </LegalPage>
  );
}
