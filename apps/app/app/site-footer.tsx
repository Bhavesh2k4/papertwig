import Link from "next/link";

// The policy pages (Phase 6 slice 3). Dodo Payments reviews the live site before approving
// live payments and wants them linked from one place on every page: the footer of the public
// pages, a line under the sign-in card, and the dashboard sidebar.

export const SUPPORT_EMAIL = "support@papertwig.com";
export const PRIVACY_EMAIL = "privacy@papertwig.com";

export const LEGAL_LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refunds", label: "Refunds" },
  { href: "/acceptable-use", label: "Acceptable use" },
  { href: "/subprocessors", label: "Subprocessors" },
] as const;

const link =
  "rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring";

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto grid max-w-5xl gap-4 px-6 py-8 text-[0.8125rem] text-muted-foreground">
        <nav aria-label="Policies">
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            <li>
              <Link href="/pricing" className={link}>
                Pricing
              </Link>
            </li>
            {LEGAL_LINKS.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={link}>
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <a href={`mailto:${SUPPORT_EMAIL}`} className={link}>
                {SUPPORT_EMAIL}
              </a>
            </li>
          </ul>
        </nav>
        <p>Payments are processed by Dodo Payments, our merchant of record.</p>
      </div>
    </footer>
  );
}

/** One line of policy links, for the signed-out pages and the dashboard sidebar. */
export function PolicyLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Policies" className={className}>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {LEGAL_LINKS.slice(0, 3).map((item) => (
          <li key={item.href}>
            <Link href={item.href} className={link}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
