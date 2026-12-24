import { Logo } from "./marks.tsx";
import { RequestedUrl } from "./requested-url.tsx";
import { GuideLines, TornBand } from "./torn-card.tsx";

const FOCUS =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-3 focus-visible:outline-ring";

// The shared not-found page, for the app and the pages Worker: the sign-in card's twin, with
// "lost" on the sheet behind (owner's pick of four, Phase 10). Each app's not-found.tsx renders
// it; Next sends the 404 status, and the page sets noindex in its metadata. `logoHref` links
// the wordmark (the app only: a pages host belongs to a customer's project).
export function NotFoundPage({
  homeHref,
  homeLabel = "Go to the home page",
  logoHref,
}: {
  homeHref: string;
  homeLabel?: string;
  logoHref?: string;
}) {
  return (
    <div className="stone-page relative isolate flex min-h-svh flex-col overflow-clip bg-background text-foreground">
      <header className="px-5 py-[clamp(1rem,3.5svh,1.75rem)] sm:px-9">
        {logoHref ? (
          <a
            href={logoHref}
            aria-label="Papertwig, home"
            className={`inline-block rounded-sm ${FOCUS}`}
          >
            <Logo size={28} />
          </a>
        ) : (
          <Logo size={28} title="Papertwig" />
        )}
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pt-2 pb-[clamp(1rem,12svh,7rem)] sm:px-6 [@media(max-height:499px)]:pb-4">
        <div className="relative w-full max-w-[440px]">
          <GuideLines />
          <div className="torn-card">
            <TornBand word="lost" />
            <div className="px-6 pt-3.5 pb-[clamp(1.25rem,5svh,2.25rem)] sm:px-10">
              <h1 className="font-display text-[34px] leading-[1.05] font-[750] tracking-[-0.03em]">
                Page not found
              </h1>
              <p className="mt-2 mb-[clamp(1rem,3.5svh,1.5rem)] text-[0.9375rem] leading-normal text-pretty text-muted-foreground">
                There’s nothing at <RequestedUrl />. Look for a typo, or if a link brought you here,
                the page was probably moved or deleted.
              </p>
              <a
                href={homeHref}
                className={`flex h-12 items-center justify-center rounded-sm bg-primary px-6 text-base font-semibold text-primary-foreground transition-colors hover:bg-primary/88 ${FOCUS}`}
              >
                {homeLabel}
              </a>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
