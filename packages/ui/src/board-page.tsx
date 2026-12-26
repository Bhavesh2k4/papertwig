import { type BannerPlace, type BoardPage, boardColours } from "@papertwig/core/board-page";
import { buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import type { CSSProperties, ReactNode } from "react";

// What an owner adds around the feedback board (Phase 10; core board-page.ts), drawn once: the
// board's own pages (apps/pages) and the picture of it in the dashboard. Sizes follow the width
// of the `@container` around it, so the dashboard can show a phone's.

const WORD =
  "inline-flex min-h-11 items-center rounded-sm break-words outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
/** The owner's customers write these, on a domain every customer shares. */
const REL = "nofollow noopener noreferrer";

/** Where a logo or a banner's picture is served (apps/pages files/board). */
const picture = (origin: string, imageId: string) => `${origin}/files/board/${imageId}`;

/** The owner's colour on the button, pressed votes, the open tab's line and banners' links. */
export function boardStyle(page: BoardPage | undefined): CSSProperties {
  if (!page?.colour) return { "--tool-ink": "var(--foreground)" } as CSSProperties;
  const { fill, text, ink } = boardColours(page.colour);
  return {
    "--primary": fill,
    "--primary-foreground": text,
    "--tool-ink": ink,
  } as CSSProperties;
}

/** The name with its logo, the links and the button in a row, over the tabs. */
export function BoardTop({
  page,
  origin = "",
  name,
  button,
  tabs,
}: {
  page: BoardPage | undefined;
  /** The board's own address, for a picture of it on another one. */
  origin?: string;
  name: ReactNode;
  button?: ReactNode;
  tabs: ReactNode;
}) {
  return (
    <header className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex min-h-11 flex-wrap items-center gap-x-5 gap-y-3 @max-2xl:gap-y-1">
        <div className="mr-auto flex min-w-0 items-center gap-2.5">
          {page?.logo ? (
            <img
              src={picture(origin, page.logo)}
              alt=""
              className="h-8 w-auto max-w-32 shrink-0 object-contain"
              data-testid="board-logo"
            />
          ) : null}
          {name}
        </div>
        {page && page.links.length > 0 ? (
          <nav
            aria-label="Links"
            className="flex flex-wrap gap-x-5 text-sm text-muted-foreground @max-2xl:order-last @max-2xl:w-full"
          >
            <Links links={page.links} />
          </nav>
        ) : null}
        {button}
      </div>
      {tabs}
    </header>
  );
}

/** The banners around the page's own content, and the footer under it. */
export function BoardBody({
  page,
  origin = "",
  children,
}: {
  page: BoardPage | undefined;
  /** The board's own address, for a picture of it on another one. */
  origin?: string;
  children: ReactNode;
}) {
  if (!page) return children;
  const at = (place: BannerPlace) => {
    const banners = page.banners.filter((b) => b.place === place);
    return banners.length > 0 ? (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {banners.map((b, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: banners have no id and keep no state
          <BannerCard key={i} banner={b} origin={origin} />
        ))}
      </div>
    ) : null;
  };
  const side = at("side");
  return (
    <>
      {at("top")}
      {side ? (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 @5xl:grid-cols-[minmax(0,1fr)_240px]">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6">{children}</div>
          {side}
        </div>
      ) : (
        children
      )}
      {at("bottom")}
      {page.footer && (page.footer.words || page.footer.links.length > 0) ? (
        <footer className="flex flex-wrap items-center gap-x-5 border-t border-border pt-2 text-sm text-muted-foreground">
          {page.footer.words ? <p className="py-3 break-words">{page.footer.words}</p> : null}
          <Links links={page.footer.links} />
        </footer>
      ) : null}
    </>
  );
}

function Links({ links }: { links: BoardPage["links"] }) {
  return links.map((l, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: links have no id and keep no state
    <a key={i} href={l.url} rel={REL} className={cn(WORD, "hover:text-foreground")}>
      {l.name}
    </a>
  ));
}

function BannerCard({
  banner: { place, image, title, words, url, button },
  origin = "",
}: {
  banner: BoardPage["banners"][number];
  /** The board's own address, for a picture of it on another one. */
  origin?: string;
}) {
  const side = place === "side";
  return (
    <aside
      aria-label={title}
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] gap-3 rounded-sm border border-border bg-card p-4",
        !side && "@2xl:flex @2xl:items-center @2xl:gap-5",
      )}
      data-testid={`banner-${place}`}
    >
      {image ? (
        <img
          src={picture(origin, image)}
          alt=""
          className={cn(
            "h-auto max-h-60 max-w-full rounded-[3px] object-contain",
            !side && "@2xl:max-h-20 @2xl:max-w-44",
          )}
        />
      ) : null}
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="text-[0.9375rem] font-semibold text-pretty break-words">{title}</p>
        {words ? (
          <p className="text-sm text-pretty break-words text-muted-foreground">{words}</p>
        ) : null}
      </div>
      {url ? (
        <a
          href={url}
          target="_blank"
          rel={`${REL} sponsored`}
          className={
            side
              ? cn(WORD, "-my-2 justify-self-start text-sm font-semibold text-tool-ink")
              : cn(buttonVariants(), "h-11 shrink-0 justify-self-start px-5")
          }
        >
          {button || "Learn more"}
          {side ? <span aria-hidden>&nbsp;↗</span> : null}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
    </aside>
  );
}
