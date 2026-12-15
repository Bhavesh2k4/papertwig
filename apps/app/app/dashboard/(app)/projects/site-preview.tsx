import Link from "next/link";

// A small browser window on a dotted tile: the project's address in the bar and its name
// over grey lines, standing in for its pages. "lg" is the create form's live preview
// (decorative); "sm" is a project card's, whose name is the card's heading and whose bar
// holds the card's copy and open buttons (`actions`). With `href`, the name is a link that
// covers the whole window, so the card opens its project.
export function SitePreview({
  name,
  slug,
  suffix,
  size = "lg",
  actions,
  href,
  className,
}: {
  name: string;
  slug: string;
  suffix: string;
  size?: "lg" | "sm";
  actions?: React.ReactNode;
  href?: string;
  className?: string;
}) {
  const lg = size === "lg";
  const bar = "h-1.5 rounded-full bg-muted";
  return (
    <div
      aria-hidden={lg ? true : undefined}
      className={`relative overflow-hidden rounded-xl bg-canvas bg-[radial-gradient(var(--border)_1px,transparent_1.3px)] bg-size-[16px_16px] ${className ?? ""}`}
    >
      <div
        className={`absolute rounded-xl bg-card shadow-auth-sheet transition-transform duration-500 ease-out motion-reduce:transition-none ${
          lg
            ? "inset-x-6 top-10 -bottom-8 lg:inset-x-10"
            : "inset-x-4 top-5 -bottom-6 group-hover/card:-translate-y-1"
        }`}
      >
        <div className="relative z-10 flex h-9 items-center gap-1 border-b border-divider pr-1 pl-3">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-border" />
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-border" />
          <span
            className={`ml-1.5 flex h-6 min-w-0 flex-1 items-center rounded-md bg-muted px-2 font-mono text-[0.6875rem] ${
              lg ? "mr-2 justify-center" : ""
            }`}
          >
            <span className="truncate">
              {slug || <span className="text-subtle-foreground">acme</span>}
              <span className="text-subtle-foreground">{suffix}</span>
            </span>
          </span>
          {actions}
        </div>
        <div className={`grid ${lg ? "gap-2.5 px-6 py-5" : "gap-2 px-4 py-3.5"}`}>
          {name ? (
            lg ? (
              <p className="mb-1 truncate font-display text-[1.375rem] leading-tight font-extrabold tracking-[-0.03em]">
                {name}
              </p>
            ) : (
              <h2
                title={name}
                className="truncate font-display text-base leading-tight font-extrabold tracking-[-0.03em]"
              >
                {href ? (
                  <Link
                    href={href}
                    className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:underline focus-visible:after:ring-2 focus-visible:after:ring-ring"
                  >
                    {name}
                  </Link>
                ) : (
                  name
                )}
              </h2>
            )
          ) : (
            <span aria-hidden className="mt-1 mb-2 h-4 w-2/5 rounded bg-border" />
          )}
          <span aria-hidden className={`${bar} w-full`} />
          <span aria-hidden className={`${bar} w-[88%]`} />
          <span aria-hidden className={`${bar} w-[64%]`} />
          {lg ? (
            <span aria-hidden className="mt-2.5 grid grid-cols-2 gap-2.5">
              <span className="h-[72px] rounded-lg bg-muted/70" />
              <span className="h-[72px] rounded-lg bg-muted/70" />
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
