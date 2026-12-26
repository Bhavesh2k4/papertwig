// The respondent form's look (owner's builder mockups, docs/design/ui-refresh): a white
// stage filling its box, one centred column up to 560px, underlined text answers, a thin
// progress bar on top and "Made with papertwig" (the badge) in the corner. The stage is a size
// container, so the builder's Mobile preview gets the phone layout on a wide screen:
// `@xl:` (36rem of stage width) switches to the wide layout.

import type { FormTheme } from "@papertwig/core/form-theme";
import { cn } from "@papertwig/ui/lib/utils";
import type { ReactNode } from "react";

/**
 * The whole form or ending: fills its parent, white, ink text. `customer-look` (tokens.css)
 * keeps the app's own look off it in the builder's preview; popups from it carry it too.
 */
export const stage =
  "customer-look @container relative flex min-h-full flex-1 flex-col bg-card text-foreground antialiased";

/**
 * What a theme sets that is not a colour, a font or a size (theme-style.ts): the stage's
 * attributes, which theme.css's `boxed:` and `centred:` follow.
 */
export const stageLook = (theme: FormTheme) => ({
  "data-answers": theme.answers,
  "data-align": theme.align,
});

/** Added to the form's main buttons: Start, OK, Submit and an ending's. */
export const buttonLook = (theme: FormTheme) =>
  theme.buttonStyle === "outline" &&
  "border-[1.5px] border-button-ink bg-transparent text-button-ink hover:bg-muted/70";

/** How a page comes in, from below, or from above when going back. */
export const pageMotion = (theme: FormTheme, back = false) =>
  theme.motion &&
  cn(
    "animate-in fade-in duration-300 ease-out motion-reduce:animate-none",
    theme.motion === "slide" && (back ? "slide-in-from-top-6" : "slide-in-from-bottom-6"),
  );

/**
 * For a form's pictures. In the builder they come from the form's own host, which lets the app
 * ask (its /files route); without this the dev server refuses them. Nothing on a public page.
 */
export const CORS = "anonymous";

/** One column: full width on a phone, 560px centred on a wide stage. */
export const column = "m-auto w-full max-w-[560px]";

/**
 * On a wide stage a question's number sits in a 36px column left of its title (question.tsx);
 * whatever lines up with the titles (section header, buttons) is pushed in by the same.
 */
export const indent = "@xl:pl-[2.875rem] centred:pl-0";

/** Titles' font and colour. Sizes everywhere follow the theme's --text-scale. */
export const heading = "text-question [font-family:var(--heading-font,inherit)]";

/** The welcome page's and the endings' title and text. */
export const screenTitle = `${heading} text-center text-[calc(1.75rem*var(--text-scale,1))] leading-[1.15] font-semibold tracking-[-0.02em] @xl:text-[calc(2.25rem*var(--text-scale,1))]`;
export const screenText =
  "text-center text-[calc(0.9375rem*var(--text-scale,1))] text-muted-foreground @xl:text-[calc(1.0625rem*var(--text-scale,1))]";

/** An answer typed on one line: a bottom rule only, large text; or a box round it. */
export const lineInput =
  "h-auto rounded-none border-0 border-b-[1.5px] border-answer bg-transparent px-0 pt-1 pb-2 text-[calc(1.25rem*var(--text-scale,1))] text-answer shadow-none placeholder:text-subtle-foreground focus-visible:border-answer focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:shadow-[0_1.5px_0_0_var(--color-answer)] aria-invalid:border-destructive aria-invalid:ring-0 pointer-coarse:h-auto md:text-[calc(1.25rem*var(--text-scale,1))] @xl:text-[calc(1.5rem*var(--text-scale,1))] centred:text-center boxed:rounded-lg boxed:border-[1.5px] boxed:border-input boxed:bg-muted/30 boxed:px-4 boxed:py-2.5 boxed:focus-visible:border-answer boxed:focus-visible:shadow-none boxed:aria-invalid:border-destructive";

/** The same for one part of an answer under its own label: a contact's name, a street. */
export const linePart = `${lineInput} text-[calc(1.0625rem*var(--text-scale,1))] md:text-[calc(1.0625rem*var(--text-scale,1))] @xl:text-[calc(1.125rem*var(--text-scale,1))] centred:text-left`;

/** The button that opens a list or the calendar, on the same line. */
export const lineTrigger = `${lineInput} flex w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap outline-none data-[size=default]:h-auto data-placeholder:text-subtle-foreground`;

/** The same for long answers. */
export const lineArea = `${lineInput} min-h-12 resize-none field-sizing-content`;

/** Wide logos keep their shape. Decorative: the form's name is the page's heading. */
export function LogoPicture({ src, theme }: { src: string; theme: FormTheme }) {
  return (
    <img
      src={src}
      alt=""
      crossOrigin={CORS}
      data-testid="form-logo"
      className={cn(
        "w-auto max-w-[min(240px,100%)] object-contain",
        { sm: "h-7 @xl:h-8", md: "h-10 @xl:h-12", lg: "h-14 @xl:h-18" }[theme.logoSize ?? "md"],
      )}
    />
  );
}

/**
 * The owner's logo (Phase 5 slice 6), at the top of the words (beside or under a page's
 * picture, never on it), on every page and the ending. `tools`: the builder's controls, beside
 * it or where it would go.
 */
export function FormLogo({
  src,
  theme,
  tools,
}: {
  src: string | null;
  theme: FormTheme;
  tools?: ReactNode;
}) {
  if (!src) return tools ? <div className="absolute top-4 left-4 z-10">{tools}</div> : null;
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-3 px-4 pt-4 @xl:px-6 @xl:pt-5",
        theme.logoPlace === "centre" && "justify-center",
        theme.logoPlace === "right" && "flex-row-reverse",
      )}
    >
      <LogoPicture src={src} theme={theme} />
      {tools}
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
