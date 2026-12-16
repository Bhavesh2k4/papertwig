import Link from "next/link";

// The frame and the facts every policy page shares (Phase 6 slice 3). These are drafts for
// Dodo Payments' review: the owner's adviser reviews them before launch (Phase 12), which
// PROGRESS.md and DECISIONS.md record; the pages themselves show only the date.

/** Bump when a policy's wording changes. */
export const UPDATED = "16 December 2026";

/** Who sells and whose law applies. The owner fills in a legal name and city here. */
export const SELLER = {
  who: "an independent developer based in India",
  law: "the laws of India",
  courts: "the courts of India",
};

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto grid max-w-2xl gap-8 px-6 pt-6 pb-16">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">Last updated {UPDATED}</p>
      </header>
      {children}
    </main>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function List({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-6">{children}</ul>;
}

const inline =
  "rounded-sm text-tool-ink underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Mail({ to }: { to: string }) {
  return (
    <a href={`mailto:${to}`} className={inline}>
      {to}
    </a>
  );
}

export function Inline({ href, children }: { href: string; children: React.ReactNode }) {
  if (href.startsWith("/")) {
    return (
      <Link href={href} className={inline}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} className={inline} rel="noreferrer">
      {children}
    </a>
  );
}
