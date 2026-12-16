import { Logo } from "@papertwig/ui/marks";
import Link from "next/link";
import { PolicyLinks } from "../site-footer";

// Layout of the signed-out pages (owner's sign-in design, Phase 5b): the wordmark top
// left, one card in the middle on a faint dot grid, the policy links at the foot. The whole page fits the window without
// scrolling: on short windows (globals.css, `short:` and `tiny:`) the gaps tighten.
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col overflow-x-clip">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(color-mix(in_oklch,var(--foreground)_10%,transparent)_1px,transparent_1.3px)] bg-size-[24px_24px] [mask-image:radial-gradient(ellipse_60%_70%_at_50%_50%,black_20%,transparent_75%)]"
      />
      <header className="relative animate-rise px-5 py-7 short:py-4 sm:px-9">
        <Link
          href="/"
          aria-label="Papertwig, home"
          className="inline-block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          <Logo size={28} />
        </Link>
      </header>
      <main className="relative flex flex-1 items-center justify-center px-4 pt-2 pb-8 short:pb-4 sm:px-6">
        {children}
      </main>
      <PolicyLinks className="relative flex justify-center px-4 pb-6 text-xs text-muted-foreground short:pb-3" />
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
