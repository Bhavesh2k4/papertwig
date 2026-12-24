import { Logo } from "@papertwig/ui/marks";
import { GuideLines } from "@papertwig/ui/torn-card";
import Link from "next/link";
import { PolicyLinks, SUPPORT_EMAIL } from "../site-footer";

// Layout of the signed-out pages (owner's sign-in design, Phases 5b and 10): the wordmark top
// left, one card in the middle framed by thin guide lines, the policy links at the foot. The
// whole page fits the window without scrolling: on short windows (globals.css, `short:` and
// `tiny:`) the gaps tighten.
export function AuthShell({
  children,
  policiesInCard = false,
}: {
  children: React.ReactNode;
  /** The card links Terms and Privacy itself (sign-in), so the foot has only our address. */
  policiesInCard?: boolean;
}) {
  return (
    <div className="stone-page relative isolate flex min-h-svh flex-col overflow-clip bg-background">
      <header className="px-5 py-7 short:pt-4.5 short:pb-3 sm:px-9 tiny:pt-3.5 tiny:pb-2">
        <Link
          href="/"
          aria-label="Papertwig, home"
          className="inline-block rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-3 focus-visible:outline-ring"
        >
          <Logo size={28} />
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pt-2 pb-8 short:pb-4.5 sm:px-6 tiny:pb-3">
        <div className="relative w-full max-w-[440px]">
          <GuideLines />
          {children}
        </div>
      </main>
      <footer className="flex justify-center px-4 pb-6 text-[0.8125rem] text-muted-foreground short:pb-3.5 tiny:pb-2.5">
        {policiesInCard ? (
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="rounded-sm underline-offset-3 outline-none hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-3 focus-visible:outline-ring"
          >
            {SUPPORT_EMAIL}
          </a>
        ) : (
          <PolicyLinks />
        )}
      </footer>
    </div>
  );
}

// Google's "G" for the sign-in button, as Google's branding guidelines require it: its
// four brand colours are part of the mark (theme.css, --google-*).
export function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-[18px]">
      <path
        fill="var(--google-red)"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="var(--google-blue)"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="var(--google-yellow)"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="var(--google-green)"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
