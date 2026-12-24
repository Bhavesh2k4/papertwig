"use client";

import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ComponentProps, useEffect, useRef } from "react";

// What "New form" and "New project" share (owner's pick, 2026-12-24): no dialog, a new row or
// card opens in the list and is typed into. The address holds it (?new=1), so it opens from a
// link anywhere and the Back button closes it.

/** Text typed straight into, with no box; the caret and the pale row show where. */
export const bareInput =
  "min-w-0 bg-transparent caret-ring outline-none placeholder:text-subtle-foreground";

/**
 * Focuses the name when the row opens. Escape and ✕ go to `closeHref`, then focus returns to
 * the link that opened it (`opener`, its id). Without `closeHref` it is the page's own form,
 * so it neither closes nor takes the focus.
 */
export function useInPlace(closeHref: string | null, opener: string) {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const closed = useRef(false);
  const closes = closeHref !== null;
  useEffect(() => {
    if (closes) nameRef.current?.focus();
    return () => {
      if (closed.current) requestAnimationFrame(() => document.getElementById(opener)?.focus());
    };
  }, [closes, opener]);
  return {
    nameRef,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== "Escape" || closeHref === null) return;
      closed.current = true;
      router.replace(closeHref, { scroll: false });
    },
    close: closeHref ? (
      <Link
        href={closeHref}
        replace
        scroll={false}
        aria-label="Cancel"
        onClick={() => {
          closed.current = true;
        }}
        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
      >
        <XIcon aria-hidden />
      </Link>
    ) : null,
  };
}

/** The button that creates it, with the key that does the same. */
export function CreateButton({
  pending,
  children,
  ...props
}: ComponentProps<typeof Button> & { pending: boolean }) {
  return (
    <Button type="submit" disabled={pending} aria-busy={pending} {...props}>
      {pending ? "Creating…" : children}
      <span aria-hidden className="rounded-sm bg-primary-foreground/15 px-1.5 text-xs">
        ↵
      </span>
    </Button>
  );
}
