// The respondent form's look (owner's builder mockups, docs/design/ui-refresh): a white
// stage filling its box, one centred column up to 560px, underlined text answers, a thin
// progress bar on top and "Made with papertwig" (the badge) in the corner. The stage is a size
// container, so the builder's Mobile preview gets the phone layout on a wide screen:
// `@xl:` (36rem of stage width) switches to the wide layout.

/**
 * The whole form or ending: fills its parent, white, ink text. `customer-look` (tokens.css)
 * keeps the app's own look off it in the builder's preview; popups from it carry it too.
 */
export const stage =
  "customer-look @container relative flex min-h-full flex-1 flex-col bg-card text-foreground antialiased";

/** One column: full width on a phone, 560px centred on a wide stage. */
export const column = "m-auto w-full max-w-[560px]";

/**
 * On a wide stage a question's number sits in a 36px column left of its title (question.tsx);
 * whatever lines up with the titles (section header, buttons) is pushed in by the same.
 */
export const indent = "@xl:pl-[2.875rem]";

/** An answer typed on one line: a bottom rule only, large text. */
export const lineInput =
  "h-auto rounded-none border-0 border-b-[1.5px] border-foreground bg-transparent px-0 pt-1 pb-2 text-xl shadow-none placeholder:text-subtle-foreground focus-visible:border-foreground focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:shadow-[0_1.5px_0_0_var(--color-foreground)] aria-invalid:border-destructive aria-invalid:ring-0 pointer-coarse:h-auto md:text-xl @xl:text-2xl";

/** The same for long answers. */
export const lineArea = `${lineInput} min-h-12 resize-none field-sizing-content`;

/**
 * The owner's logo (Phase 5 slice 6), at the top of the stage over the question column, on
 * every page and the ending. Wide logos keep their shape: 40px tall (48px on a wide stage),
 * up to 240px wide. Decorative: the form's name is the page's heading.
 */
export function FormLogo({ src }: { src: string | null }) {
  if (!src) return null;
  return (
    <div className="shrink-0 px-6 pt-6 @xl:px-16 @xl:pt-8">
      <div className={column}>
        <img
          src={src}
          alt=""
          data-testid="form-logo"
          className="h-10 w-auto max-w-[min(240px,100%)] object-contain object-left @xl:h-12"
        />
      </div>
    </div>
  );
}

/**
 * The badge (Phase 5 slice 2). On a public form it links to our landing page, tagged and
 * `nofollow` (PRODUCT.md), in a new tab: the visitor's answers stay and an embedded form
 * never navigates its frame. No referrer or opener, so the form's address and query
 * (prefilled answers, `?ref=` codes) stay here. In the builder's preview it is plain text.
 */
export function MadeWith({ href }: { href?: string }) {
  const label = (
    <>
      Made with <b className="font-bold">papertwig</b>
    </>
  );
  return (
    <p className="text-[11px] text-muted-foreground">
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="nofollow noopener noreferrer"
          className="rounded-sm outline-none hover:text-foreground hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring"
        >
          {label}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        label
      )}
    </p>
  );
}

/**
 * What sits at the bottom left of every page of the form and its ending: the badge, and the
 * link to the owner's own privacy notice. A new tab, so the visitor's answers stay; no
 * referrer or opener, so the form's address and query stay here. A half-typed address in the
 * builder shows no link.
 */
export function StageFoot({
  badge,
  badgeHref,
  privacyUrl,
}: {
  badge: boolean;
  badgeHref?: string;
  privacyUrl?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {badge ? <MadeWith href={badgeHref} /> : null}
      {privacyUrl?.startsWith("https://") ? (
        <a
          href={privacyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-sm text-[11px] text-muted-foreground underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          Privacy notice
        </a>
      ) : null}
    </div>
  );
}
