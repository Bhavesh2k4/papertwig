import { cn } from "cn";
import { Logo } from "./marks.tsx";
import { RequestedUrl } from "./requested-url.tsx";
import { Torn404 } from "./torn-404.tsx";

// The shared not-found page (docs/design/ui-refresh/404.html), for the app and the pages
// Worker. Each app's not-found.tsx renders it; Next sends the 404 status, and the page
// sets noindex in its metadata. `logoHref` links the wordmark (the app only: a pages host
// belongs to a customer's project).
export function NotFoundPage({ homeHref, logoHref }: { homeHref: string; logoHref?: string }) {
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="px-5 py-[clamp(0.75rem,3.5svh,1.75rem)] sm:px-10">
        {logoHref ? (
          <a
            href={logoHref}
            aria-label="Papertwig, home"
            className="inline-block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
          >
            <Logo size={28} />
          </a>
        ) : (
          <Logo size={28} title="Papertwig" />
        )}
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-5 pb-[clamp(1rem,10svh,6rem)] text-center sm:px-6">
        {/* The art gives way to the window's height (about 24rem of text and space around
            it), so the page fits without scrolling down to short landscape phones. */}
        <Torn404 className="block h-auto w-full max-w-[min(820px,max(8rem,calc((100svh-24rem)*2.05)))]" />
        <h1 className="mt-5 font-display text-[clamp(32px,9vw,64px)] leading-[0.95] font-extrabold tracking-[-0.05em]">
          Nothing's <span className="font-serif font-normal tracking-[-0.02em] italic">nested</span>{" "}
          here.
        </h1>
        <RequestedUrl />
        <a
          href={homeHref}
          className={cn(
            "mt-8 inline-flex h-11 items-center rounded-full bg-primary px-5 text-[0.9375rem] font-semibold text-primary-foreground outline-none hover:bg-primary/85",
            "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-3 focus-visible:ring-offset-background",
          )}
        >
          Back to home
        </a>
      </main>
    </div>
  );
}
