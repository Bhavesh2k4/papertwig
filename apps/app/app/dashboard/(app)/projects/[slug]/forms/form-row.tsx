import type { Figure } from "@papertwig/core/overview";
import type { FormSummary } from "@papertwig/db/form";
import { Badge } from "@papertwig/ui/components/badge";
import { buttonVariants } from "@papertwig/ui/components/button";
import { TableCell, TableRow } from "@papertwig/ui/components/table";
import { cn } from "@papertwig/ui/lib/utils";
import { ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { CopyButton } from "../../../../copy-button";
import { FigureChange } from "../../../../figure-change";
import { SparkLine } from "../../../../spark-line";
import { FORM_STATES, type FormState, StatusDot } from "../../../../status-dot";
import { FormRowActions } from "../../../forms/form-row-actions";

const number = new Intl.NumberFormat("en-GB");

/** The period every row counts. */
export const ROW_DAYS = 30;

const cell = "px-3.5 py-3.5 max-md:p-0";
const label = "block text-xs text-muted-foreground";

// One form in the list (Phase 10; owner's pick, 2026-12-24): its last 30 days, how many who
// started it finished, and its newest response. A draft has a button to finish it instead.
// The name's link covers the row; what else can be clicked lies above it.
export function FormRow({
  form,
  state,
  link,
  responses,
  completion,
  last,
  canDelete,
}: {
  form: FormSummary;
  state: FormState;
  /** Where visitors open it; null for a draft. */
  link: { host: string; url: string } | null;
  responses: Figure;
  completion: number | null;
  /** How long ago its newest response came. */
  last: string | null;
  canDelete: boolean;
}) {
  const { id, name, questionCount: questions } = form;
  const waitlist = form.kind === "waitlist";
  const n = responses.now ?? 0;
  const noun = waitlist ? (n === 1 ? "signup" : "signups") : n === 1 ? "response" : "responses";
  return (
    <TableRow className="group/row relative border-divider hover:bg-background max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto_auto] max-md:items-center max-md:gap-3 max-md:py-3.5 max-md:pr-2.5 max-md:pl-[18px]">
      <TableCell className={cn(cell, "w-full max-w-0 md:pl-[18px] max-md:max-w-none")}>
        <span className="flex min-w-0 items-center gap-2">
          <Link
            href={`/dashboard/forms/${id}`}
            className="min-w-0 truncate text-[0.9375rem] font-semibold tracking-[-0.01em] outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          >
            {name}
          </Link>
          {waitlist ? <Badge variant="tool">Waitlist</Badge> : null}
          {state === "closed" ? <StatusDot state={state} /> : null}
        </span>
        <span className="mt-0.5 block truncate text-[0.8125rem] text-muted-foreground">
          {link ? (
            <>
              {state === "live" ? <span className="sr-only">{FORM_STATES.live}: </span> : null}
              <span className="max-md:hidden">{link.host}</span>/{form.slug}
            </>
          ) : (
            `${FORM_STATES.draft} · ${questions} ${questions === 1 ? "question" : "questions"}`
          )}
        </span>
      </TableCell>
      {link ? (
        <>
          <TableCell className={cn(cell, "max-md:hidden")}>
            <div className="h-8 w-[150px] lg:w-[170px]">
              <SparkLine days={responses.days} tone={waitlist ? "second" : "main"} />
            </div>
          </TableCell>
          <TableCell className={cn(cell, "text-right")}>
            <Link
              href={`/dashboard/forms/${id}/responses`}
              className="group/count relative z-10 inline-block rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-baseline justify-end gap-2 tabular-nums">
                <FigureChange figure={responses} />{" "}
                <span className="text-[0.9375rem] font-semibold underline-offset-4 group-hover/count:underline">
                  {number.format(n)}
                </span>
              </span>{" "}
              <span className={label}>
                <span className="max-md:sr-only">{noun}</span> in {ROW_DAYS} days
                <span className="sr-only"> to {name}</span>
              </span>
            </Link>
          </TableCell>
          <TableCell className={cn(cell, "text-right max-md:hidden")}>
            {completion === null ? null : (
              <>
                <span className="block text-[0.9375rem] font-semibold tabular-nums">
                  {completion}%
                </span>{" "}
                <span className={label}>finished it</span>
              </>
            )}
          </TableCell>
          <TableCell
            className={cn(cell, "text-right text-[0.8125rem] text-muted-foreground max-lg:hidden")}
          >
            {last}
          </TableCell>
        </>
      ) : (
        <TableCell colSpan={4} className={cn(cell, "text-right")}>
          <Link
            href={`/dashboard/forms/${id}`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "relative z-10")}
          >
            Finish and publish<span className="sr-only"> {name}</span>
          </Link>
        </TableCell>
      )}
      <TableCell className={cn(cell, "md:pr-2.5 md:pl-0")}>
        <span className="relative z-10 flex items-center justify-end">
          {link ? (
            <span className="flex opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 max-md:hidden pointer-coarse:opacity-100">
              <CopyButton value={link.url} label={`Copy link to ${name}`} />
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${name} in a new tab`}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
              >
                <ExternalLinkIcon aria-hidden className="size-3.5" />
              </a>
            </span>
          ) : null}
          <FormRowActions id={id} name={name} url={link?.url ?? null} canDelete={canDelete} />
        </span>
      </TableCell>
    </TableRow>
  );
}
