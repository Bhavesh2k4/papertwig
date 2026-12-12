// The respondent form's look (owner's builder mockups, docs/design/ui-refresh): a white
// stage filling its box, one centred column up to 560px, underlined text answers, a thin
// progress bar on top and "Made with papertwig" in the corner. The stage is a size
// container, so the builder's Mobile preview gets the phone layout on a wide screen:
// `@xl:` (36rem of stage width) switches to the wide layout.

/** The whole form or ending: fills its parent, white, ink text. */
export const stage =
  "@container relative flex min-h-full flex-1 flex-col bg-card text-foreground antialiased";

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

export function MadeWith() {
  return (
    <p className="text-[11px] text-muted-foreground">
      Made with <b className="font-bold">papertwig</b>
    </p>
  );
}
