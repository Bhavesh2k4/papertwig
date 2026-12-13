import type { Metadata } from "next";

// Papertwig's own short privacy notice (Phase 4 slice 7), linked from our waitlist form's
// footer. The owner approves its wording; the full legal pages replace it in Phase 7.
// Facts only: what the code keeps and which providers run it (DECISIONS 2026-12-13).
export const metadata: Metadata = { title: "Privacy notice" };

const CONTACT = "privacy@papertwig.com";

export default function Privacy() {
  return (
    <main className="mx-auto grid max-w-2xl gap-8 px-6 py-16">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">Privacy notice</h1>
        <p className="text-muted-foreground">Updated 13 December 2026</p>
      </header>

      <p>
        This covers Papertwig's own waitlist and the papertwig.com website. Forms on papertwig.link
        made by other people are run by them, and their own notice applies.
      </p>

      <Section title="What we keep when you join our waitlist">
        <ul className="list-disc space-y-1 pl-6">
          <li>Your email address, and your name if you give it.</li>
          <li>Your referral link, who invited you, and how many friends you've invited.</li>
          <li>When you joined and when you confirmed your email.</li>
        </ul>
      </Section>

      <Section title="Why">
        <p>
          To keep your place on the list, send you the link to confirm your email, and tell you when
          Papertwig opens. We don't sell your data or use it for ads.
        </p>
      </Section>

      <Section title="Who helps us">
        <ul className="list-disc space-y-1 pl-6">
          <li>
            Cloudflare runs our websites, checks that visitors aren't bots, and keeps request logs,
            which include your IP address, for 7 days.
          </li>
          <li>
            Cloudflare Web Analytics counts visits to papertwig.com, without cookies and without
            keeping your IP address. Forms on papertwig.link don't use it.
          </li>
          <li>Neon stores our database in Frankfurt, Germany.</li>
          <li>Resend sends our emails, from Ireland.</li>
        </ul>
      </Section>

      <Section title="Signing in">
        <p>
          If you sign in to papertwig.com, we keep your name and email address, and your profile
          picture if you sign in with Google, to run your account. If you came to us from the "Made
          with papertwig" link on a form, we note that on your account, and nothing about the form.
          A cookie keeps you signed in.
        </p>
      </Section>

      <Section title="How long we keep it">
        <p>
          Until you leave the waitlist, or until we close it after launch. Request logs are deleted
          after 7 days.
        </p>
      </Section>

      <Section title="Your choices">
        <p>
          Leave the waitlist any time: the link in your confirmation email has a "Leave the
          waitlist" option, which deletes your entry at once. To see, correct or delete anything
          else we hold about you, email{" "}
          <a href={`mailto:${CONTACT}`} className="text-tool-ink underline underline-offset-4">
            {CONTACT}
          </a>
          .
        </p>
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}
