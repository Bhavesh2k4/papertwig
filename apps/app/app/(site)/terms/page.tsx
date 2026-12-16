import type { Metadata } from "next";
import { SUPPORT_EMAIL } from "../../site-footer";
import { Inline, LegalPage, List, Mail, SELLER, Section } from "../legal";

// Terms of service (Phase 6 slice 3): a draft for Dodo Payments' review, in our own words.
// Facts only about what the product does; the owner's adviser reviews it in Phase 12.
export const metadata: Metadata = { title: "Terms of service" };

export default function Terms() {
  return (
    <LegalPage title="Terms of service">
      <Section title="About these terms">
        <p>
          Papertwig is a set of tools for makers: Pitcher Forms (forms and waitlists), Acorn
          Feedback and Dandelion Testimonials. It is run by {SELLER.who} (“we”, “us”). These terms
          are the agreement between us and you when you create an account or use Papertwig.
        </p>
        <p>
          You must be at least 18 to create an account. If you use Papertwig for a company or other
          organisation, you agree to these terms on its behalf and confirm you may do so.
        </p>
      </Section>

      <Section title="Your account">
        <List>
          <li>Give a real email address you can receive mail at, and keep it up to date.</li>
          <li>
            Keep access to your email and Google account safe: anyone who can sign in as you can act
            as you.
          </li>
          <li>You are responsible for what happens in your account and workspaces.</li>
          <li>
            Tell us at <Mail to={SUPPORT_EMAIL} /> if you think someone else has used your account.
          </li>
        </List>
      </Section>

      <Section title="Plans and payment">
        <p>
          Papertwig has a free plan and paid plans, with the prices and limits shown on our{" "}
          <Inline href="/pricing">pricing page</Inline>. Pages on the free plan show a “Made with
          papertwig” badge.
        </p>
        <p>
          Paid plans are sold through Dodo Payments, our merchant of record. When you buy a plan,
          you buy it from Dodo Payments, which takes the payment, adds any sales tax or VAT, and
          sends your invoice. Its{" "}
          <Inline href="https://dodopayments.com/legal/buyer-terms">buyer terms</Inline> apply to
          the payment as well as these terms.
        </p>
        <List>
          <li>
            A plan renews automatically each month or each year, whichever you chose, until you
            cancel it.
          </li>
          <li>
            If we change a price, we email you at least 30 days before it applies to your next
            renewal. You can cancel before then.
          </li>
          <li>
            If a renewal payment fails, Dodo Payments tries again for a while; if it still fails,
            your workspace moves to the free plan.
          </li>
        </List>
      </Section>

      <Section title="Cancelling and refunds">
        <p>
          You can cancel at any time, and you keep your plan until the end of the period you paid
          for. Refunds are covered by our <Inline href="/refunds">refund policy</Inline>.
        </p>
      </Section>

      <Section title="Your content">
        <p>
          You own what you put into Papertwig and what your visitors send you: forms, answers,
          files, ideas, comments and testimonials. You let us store, copy, process and show it only
          as needed to run Papertwig for you, for example to publish your page or send your emails.
        </p>
        <p>
          When your forms collect personal data from other people, you decide what to collect and
          why, so you are responsible for it under data protection law. You must have a lawful
          reason to collect it, tell people how you use it (each form can link to your own privacy
          notice), and answer their requests. We process it for you as described in our{" "}
          <Inline href="/privacy">privacy policy</Inline> and with the providers on our{" "}
          <Inline href="/subprocessors">subprocessors</Inline> page.
        </p>
        <p>
          Testimonials and social posts you show must be real, and you must have the permission of
          the person who wrote them.
        </p>
      </Section>

      <Section title="Acceptable use">
        <p>
          Follow our <Inline href="/acceptable-use">acceptable use policy</Inline>. If content or an
          account breaks it, we may take content down, unpublish pages or suspend the account. Where
          we can, we tell you first and give you a chance to fix it.
        </p>
      </Section>

      <Section title="Our service">
        <List>
          <li>
            We work to keep Papertwig available and your data safe, but we can't promise it will
            never be interrupted or free of errors.
          </li>
          <li>
            We improve Papertwig over time, so features may change. We won't take away a feature
            that is part of your paid plan during a period you've already paid for.
          </li>
          <li>
            If we ever close Papertwig, we will tell you at least 30 days before, and you will be
            able to export your responses before it closes.
          </li>
        </List>
      </Section>

      <Section title="Ending">
        <p>
          You can stop using Papertwig at any time. Deleting a workspace deletes its projects,
          forms, responses and files. To delete your account, email <Mail to={SUPPORT_EMAIL} />. We
          may suspend or close an account that seriously or repeatedly breaks these terms.
        </p>
      </Section>

      <Section title="Liability">
        <p>
          Papertwig is provided as it is. As far as the law allows, we are not liable for indirect
          or consequential loss, such as lost profits, revenue or data, and our total liability to
          you for any claim is limited to what you paid us in the 12 months before the claim.
          Nothing in these terms limits liability that the law does not allow to be limited.
        </p>
        <p>
          If someone makes a claim against us because of your content or your breach of these terms
          or the law, you will cover our reasonable costs of that claim.
        </p>
      </Section>

      <Section title="Changes to these terms">
        <p>
          If we change these terms in a way that matters, we email you at least 14 days before the
          change applies. If you keep using Papertwig after that, the new terms apply. The date at
          the top shows the last change.
        </p>
      </Section>

      <Section title="Law">
        <p>
          These terms are governed by {SELLER.law}, and disputes go to {SELLER.courts}. If you are a
          consumer, you also keep any rights the law of your own country gives you.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions about these terms: <Mail to={SUPPORT_EMAIL} />.
        </p>
      </Section>
    </LegalPage>
  );
}
