import { buttonVariants } from "@papertwig/ui/components/button";
import Link from "next/link";

/** "25–48 of 130", and the way to the pages beside it; nothing when all fit on one. */
export function Pager({
  page,
  size,
  matched,
  href,
}: {
  page: number;
  size: number;
  matched: number;
  /** The address of a page; the first has none in it. */
  href: (page: number | undefined) => string;
}) {
  if (matched <= size) return null;
  const to = Math.min(page * size, matched);
  const step = (n: number, label: string) => (
    <Link
      href={href(n > 1 ? n : undefined)}
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-2">
      <p className="mr-auto text-[0.8125rem] text-muted-foreground tabular-nums">
        {(page - 1) * size + 1}–{to} of {matched.toLocaleString("en-US")}
      </p>
      {page > 1 ? step(page - 1, "Previous") : null}
      {to < matched ? step(page + 1, "Next") : null}
    </nav>
  );
}
