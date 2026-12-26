import type { Metadata } from "next";
import { PRIVACY_EMAIL } from "../../site-footer";
import { Inline, LegalPage, List, Mail, Section } from "../legal";

// Privacy policy (Phase 6 slice 3), replacing the short notice of Phase 4 slice 7 at the same
// address, which waitlist forms link to. Facts only: what the code keeps, for how long, and
// which providers run it (subprocessors page). A draft until the Phase 12 review.
export const metadata: Metadata = { title: "Privacy policy" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy">
      <Section title="Who this covers">
        <p>
          This covers papertwig.com, your Papertwig account and our own waitlist. Forms, boards and
          walls on papertwig.link and on customers' own domains belong to the customers who made
          them: for what you send there, that customer decides what is collected and why, and we
          process it for them. Their own privacy notice applies, and a form can link to it.
        </p>
      </Section>

      <Section title="What we keep">
        <p>
          <strong>If you have an account:</strong>
        </p>
        <List>
          <li>Your email address and name, and your profile picture if you sign in with Google.</li>
          <li>
            For each signed-in session, the IP address and browser it came from, until the session
            ends.
          </li>
          <li>
            Whether you came to us from the “Made with papertwig” badge on a form, and nothing about
            that form.
          </li>
          <li>
            What you create: workspaces, projects, forms and their settings, and uploaded images.
          </li>
          <li>
            Your plan and its status, and the customer and subscription IDs Dodo Payments gives
            them. Card and bank details go to Dodo Payments and never reach us.
          </li>
          <li>
            If you connect an AI app: which app, what you allowed it to do, the workspaces you
            ticked for it, and a record of what it changed (which drafts it saved and what it
            published), without the content.
          </li>
          <li>Emails you send us.</li>
        </List>
        <p>
          <strong>If you fill in a form made with Papertwig:</strong> your answers and any files you
          upload, and when you sent them, kept for the form's owner. We count views and completions
          without cookies and without storing your IP address. Your IP address is used for a moment
          to stop abuse and to check you're not a bot, and isn't stored with your answers.
        </p>
        <p>
          <strong>If you leave a testimonial on a page made with Papertwig:</strong> what you write,
          your name, and your role, photo and video link if you give them. If you give the email you
          paid with, we ask that business's payment provider, such as Stripe, whether it has a
          payment from you, and if it does, once a day whether it was refunded. We do the same if
          you confirm your email in a form and agree to your answers being published as a
          testimonial. Only the business sees that email.
        </p>
        <p>
          <strong>If a business invites you to leave a testimonial:</strong> your email address,
          which the business gave us, and whether you were sent the invite, replied or unsubscribed.
          We email you for that business once, with one reminder. If you unsubscribe, we keep your
          address so that it can't invite you to the same page again.
        </p>
        <p>
          <strong>If you vote or comment on a feedback board made with Papertwig:</strong> your
          email, your vote or comment, and your name if you give it. Your email is never shown on
          the board.
        </p>
        <p>
          <strong>If you choose “Continue with Google” on a page made with Papertwig:</strong>{" "}
          Google tells us your email address, and we keep only that, for the page you're on. It
          doesn't make you a Papertwig account.
        </p>
        <p>
          <strong>If you join our own waitlist:</strong> your email address, and your name if you
          give it; your referral link, who invited you and how many friends you've invited; and when
          you joined and confirmed your email.
        </p>
      </Section>

      <Section title="Why">
        <List>
          <li>To run your account and the service you signed up for (our contract with you).</li>
          <li>
            To keep Papertwig secure and stop spam and abuse (our legitimate interest in a safe
            service).
          </li>
          <li>To take payments and keep the records tax law requires (legal obligation).</li>
          <li>
            To keep your place on our waitlist and tell you when Papertwig opens (your consent,
            which you can withdraw by leaving).
          </li>
        </List>
        <p>We don't sell your data, and we don't use it for advertising.</p>
      </Section>

      <Section title="Who helps us">
        <p>
          A few providers run parts of Papertwig for us and only use your data to do that. They're
          listed, with what they do and where, on our{" "}
          <Inline href="/subprocessors">subprocessors</Inline> page. Our database is in Frankfurt,
          Germany, and our emails are sent from Ireland. Cloudflare serves our sites from the data
          centre nearest each visitor, so data may pass through other countries on the way.
        </p>
      </Section>

      <Section title="AI apps you connect">
        <p>
          On Starter and Pro you can connect an AI app, such as Claude or ChatGPT, to your
          workspaces. What it reads goes to the company behind that app: your projects and forms,
          and if you allow it, answers and contact details people gave you. That company handles it
          under your own agreement with them, not ours, so it isn't one of our subprocessors. You
          choose what each app may do and which workspaces it reaches, and you can disconnect it at
          any time in Account › Connected AI apps.
        </p>
      </Section>

      <Section title="Cookies">
        <p>
          papertwig.com sets one cookie to keep you signed in, and one for ten minutes at most while
          you choose “Continue with Google” on a page made with Papertwig. Pages on papertwig.link
          set a cookie only to remember that you've unlocked a password-protected form, to remember
          that you've confirmed your email on a feedback board, or to keep a form owner's own visits
          out of their counts. Cloudflare Web Analytics counts visits to papertwig.com without
          cookies. We use no advertising or tracking cookies.
        </p>
        <p>
          Some forms keep answers you haven't sent yet in your own browser, for up to a week, so you
          don't lose them if you close the page. They reach us only when you send the form.
        </p>
        <p>
          A testimonial wall that shows a post from X, Threads, Reddit or LinkedIn loads that post's
          card from there, so that company receives your IP address and what browser you use, and
          may set its own cookies. We ask X not to use the visit for ads. A wall loads nothing from
          a company whose posts it doesn't show.
        </p>
      </Section>

      <Section title="How long we keep it">
        <List>
          <li>Account data: until you delete your account.</li>
          <li>
            Forms, responses and files: until the workspace's owner deletes them or the workspace.
            Files a visitor uploads but never sends are deleted after a day.
          </li>
          <li>Records of webhook deliveries: 30 days.</li>
          <li>Records of what a connected AI app changed: 90 days.</li>
          <li>Request logs, which include IP addresses: 7 days.</li>
          <li>Our waitlist: until you leave it, or until we close it after launch.</li>
          <li>Payment records: as long as tax law requires.</li>
        </List>
        <p>Deleted data may stay in database backups until they are replaced.</p>
      </Section>

      <Section title="Your rights">
        <p>
          You can ask to see, correct, export or delete the personal data we hold about you, and
          object to how we use it. You can leave our waitlist with the link in your confirmation
          email. For everything else, email <Mail to={PRIVACY_EMAIL} />, which also handles
          complaints and grievances. We reply within 30 days.
        </p>
        <p>
          If you sent something through a customer's form, ask that customer first: they decide what
          happens to it. We'll help them answer you.
        </p>
        <p>
          If you're not happy with our answer, you can complain to the data protection authority
          where you live.
        </p>
      </Section>

      <Section title="Children">
        <p>Papertwig accounts are for people aged 18 and over.</p>
      </Section>

      <Section title="Changes">
        <p>
          When this policy changes, we update the date at the top. If a change matters, we email
          account holders before it applies.
        </p>
      </Section>
    </LegalPage>
  );
}
