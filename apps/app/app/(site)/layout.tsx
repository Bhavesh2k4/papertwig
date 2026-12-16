import { Logo } from "@papertwig/ui/marks";
import Link from "next/link";
import { SiteFooter } from "../site-footer";

// The public pages of papertwig.com: home, pricing and the policies (Phase 6 slice 3). Phase 12
// replaces the home and pricing pages with the designed ones; this frame stays plain. No
// "Sign in" link up here: the home page's own one carries a badge visitor's tag (badge.ts).
export default function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-6">
        <Link
          href="/"
          aria-label="Papertwig, home"
          className="inline-block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          <Logo size={28} />
        </Link>
        <nav aria-label="Site">
          <Link
            href="/pricing"
            className="rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Pricing
          </Link>
        </nav>
      </header>
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
