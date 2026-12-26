import { ArrowRightIcon } from "lucide-react";
import { Logo } from "../marks";
import { TornEdge } from "../torn-card";

/**
 * The badge on an ending (owner, 2026-12-25): a slip of our paper torn off at the foot of the
 * page, in our own look whatever the form's theme, so it reads over any colour or picture. The
 * whole slip is the badge's tagged link (stage.tsx MadeWith has why it opens as it does); in the
 * builder's preview it goes nowhere.
 */
export function BadgeSlip({ href }: { href?: string }) {
  const slip = (
    // A shade darker than the panels, so it shows on a white form too.
    <span className="block [--card:var(--canvas)]">
      {/* The lowest part of the edge is plain paper: the words start on it. */}
      <TornEdge wide className="-mb-3 block h-[60px] w-full" />
      <span className="-mt-px block bg-card px-6 pb-6">
        <span className="mx-auto flex max-w-[720px] flex-wrap items-center justify-between gap-x-6 gap-y-3.5">
          <span className="grid gap-1">
            <span className="flex items-baseline gap-1.5 text-[0.9375rem] font-medium">
              Made with <span className="sr-only">papertwig.</span>
              <Logo size={19} className="translate-y-[5px]" />
            </span>
            <span className="text-[0.8125rem] text-foreground/75">
              Liked this form? Build yours in minutes.
            </span>
            <span className="text-[0.8125rem] text-foreground/75">
              Also waitlists, feedback, changelogs and testimonials.
            </span>
          </span>
          <span className="inline-flex h-10 items-center gap-2 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors group-hover/slip:bg-primary/85">
            Start free
            <ArrowRightIcon
              aria-hidden
              className="size-4 transition-transform group-hover/slip:translate-x-0.5 motion-reduce:transition-none"
            />
          </span>
        </span>
      </span>
    </span>
  );
  const look =
    "customer-look app-look group/slip relative z-10 block w-full font-sans text-foreground";
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="nofollow noopener noreferrer"
      className={`${look} outline-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring`}
    >
      {slip}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : (
    <div className={look}>{slip}</div>
  );
}
