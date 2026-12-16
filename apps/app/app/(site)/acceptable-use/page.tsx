import type { Metadata } from "next";
import { SUPPORT_EMAIL } from "../../site-footer";
import { LegalPage, List, Mail, Section } from "../legal";

// Acceptable use policy (Phase 6 slice 3). The report link and takedown tools arrive with
// abuse handling in Phase 12; until then reports come by email.
export const metadata: Metadata = { title: "Acceptable use policy" };

export default function AcceptableUse() {
  return (
    <LegalPage title="Acceptable use policy">
      <p>
        Papertwig hosts pages that anyone can open, so we hold everyone who makes them to a few
        rules. They apply to everything you publish or collect with Papertwig.
      </p>

      <Section title="Don't use Papertwig to">
        <List>
          <li>
            Ask for passwords, card numbers, bank details or one-time codes, or pretend to be
            another company or person to get them.
          </li>
          <li>Spread malware, or link to it.</li>
          <li>Send spam, or collect email addresses for people who didn't ask to hear from you.</li>
          <li>
            Publish illegal content, content that sexualises minors, or content that harasses,
            threatens or incites violence or hatred against people.
          </li>
          <li>Infringe someone else's copyright, trademark or privacy.</li>
          <li>
            Show fake reviews or testimonials, or real ones without the permission of the person who
            wrote them.
          </li>
          <li>
            Collect personal data from children under 13, or sensitive data such as health data,
            unless the law allows it and you have the consent it needs.
          </li>
          <li>
            Get around plan limits or our security, overload the service, or use it to attack
            others.
          </li>
        </List>
      </Section>

      <Section title="What we do">
        <p>
          If we find content or an account that breaks these rules, we may remove the content,
          unpublish pages or suspend the account. For clear harm, such as phishing or malware, we
          act first and explain after. Otherwise we tell you and give you time to fix it.
        </p>
      </Section>

      <Section title="Report something">
        <p>
          Seen a Papertwig page that breaks these rules? Email <Mail to={SUPPORT_EMAIL} /> with its
          address and what's wrong. We look at every report.
        </p>
      </Section>
    </LegalPage>
  );
}
