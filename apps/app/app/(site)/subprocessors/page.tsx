import type { Metadata } from "next";
import { PRIVACY_EMAIL } from "../../site-footer";
import { Inline, LegalPage, Mail, Section } from "../legal";

// The providers that process personal data for Papertwig (Phase 6 slice 3). Keep in step with
// ARCHITECTURE.md: a new provider is listed here before it receives any data.
export const metadata: Metadata = { title: "Subprocessors" };

const PROVIDERS = [
  {
    name: "Cloudflare",
    what: "Runs our websites and code, stores files, queues background work, checks for bots, counts visits and forwards our email",
    where: "Worldwide, nearest the visitor",
  },
  {
    name: "Neon",
    what: "Hosts our database",
    where: "Frankfurt, Germany",
  },
  {
    name: "Resend",
    what: "Sends our emails, such as sign-in links and form notifications",
    where: "Ireland",
  },
  {
    name: "Dodo Payments",
    what: "Our merchant of record: takes payments, handles sales tax and sends invoices",
    where: "See its privacy policy",
  },
  {
    name: "Google",
    what: "Confirms your email, here or on a page made with Papertwig, only if you choose “Continue with Google”",
    where: "Worldwide",
  },
] as const;

export default function Subprocessors() {
  return (
    <LegalPage title="Subprocessors">
      <p>
        These providers process personal data for us to run Papertwig. Each only uses it for that
        purpose. See our <Inline href="/privacy">privacy policy</Inline> for what we keep.
      </p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Provider
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                What it does
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Where
              </th>
            </tr>
          </thead>
          <tbody>
            {PROVIDERS.map((p) => (
              <tr key={p.name} className="border-t border-border align-top">
                <th scope="row" className="px-4 py-3 font-medium">
                  {p.name}
                </th>
                <td className="px-4 py-3">{p.what}</td>
                <td className="px-4 py-3 text-muted-foreground">{p.where}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        As merchant of record, Dodo Payments also handles your payment details under its own{" "}
        <Inline href="https://dodopayments.com/legal/privacy-policy">privacy policy</Inline>.
      </p>
      <Section title="Changes">
        <p>
          We update this page before a new provider receives any personal data. Questions:{" "}
          <Mail to={PRIVACY_EMAIL} />.
        </p>
      </Section>
    </LegalPage>
  );
}
