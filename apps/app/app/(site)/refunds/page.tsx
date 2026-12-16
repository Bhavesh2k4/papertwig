import type { Metadata } from "next";
import { SUPPORT_EMAIL } from "../../site-footer";
import { Inline, LegalPage, List, Mail, Section } from "../legal";

// Refund and cancellation policy (Phase 6 slice 3; owner, 2026-12-16: refunds within 7 days of
// a first payment or a yearly renewal). Dodo Payments, the merchant of record, issues refunds.
export const metadata: Metadata = { title: "Refund and cancellation policy" };

export default function Refunds() {
  return (
    <LegalPage title="Refund and cancellation policy">
      <Section title="Cancelling">
        <p>
          You can cancel a paid plan at any time: in Papertwig, open Settings, then Plan and usage,
          then Manage billing, and cancel there.
        </p>
        <List>
          <li>You keep your plan until the end of the month or year you've paid for.</li>
          <li>You are not charged again.</li>
          <li>When the period ends, your workspace moves to the free plan.</li>
        </List>
      </Section>

      <Section title="Refunds">
        <List>
          <li>
            <strong>First payment for a plan:</strong> a full refund if you ask within 7 days of
            paying, monthly or yearly.
          </li>
          <li>
            <strong>Yearly renewal:</strong> a full refund if you ask within 7 days of the renewal.
          </li>
          <li>
            <strong>Monthly renewals</strong> aren't refunded, and neither is the unused part of a
            period after you cancel.
          </li>
        </List>
        <p>
          We may refuse a refund where we see fraud or repeated refund requests, or where an account
          was suspended for breaking our{" "}
          <Inline href="/acceptable-use">acceptable use policy</Inline>. If the law of your country
          gives you more rights, those rights apply.
        </p>
      </Section>

      <Section title="How to ask for a refund">
        <p>
          Email <Mail to={SUPPORT_EMAIL} /> from the address you use to sign in, and tell us which
          payment it is. Our payments are handled by Dodo Payments, our merchant of record, so Dodo
          Payments sends the refund to the card or account you paid with. Banks usually show it
          within 5 to 10 working days.
        </p>
        <p>
          If something about a charge looks wrong, please write to us before disputing it with your
          bank: we can usually sort it out faster.
        </p>
      </Section>

      <Section title="What happens to your content">
        <p>
          Nothing is deleted when a paid plan ends. Paid features stop working, and you can't add
          more than the free plan allows until you upgrade again.
        </p>
      </Section>
    </LegalPage>
  );
}
