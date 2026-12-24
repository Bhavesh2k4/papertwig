import { FormId } from "@papertwig/core";
import {
  ANALYTICS_RANGES,
  type AnalyticsRange,
  analyticsRange,
  type FormFunnel,
  formFunnel,
  rangeStart,
} from "@papertwig/core/form-events";
import { extraResponses } from "@papertwig/db/extra-responses";
import { getForm } from "@papertwig/db/form";
import { readFormStats, readLiveQuestions } from "@papertwig/db/form-stats";
import { buttonVariants } from "@papertwig/ui/components/button";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@papertwig/ui/components/table";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withWorkspace } from "@/lib/server.ts";
import { formState } from "../../../../status-dot";
import { FormBar } from "../form-bar";

export const metadata: Metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

const number = new Intl.NumberFormat("en-GB");
const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 0 });

// A form's analytics (Phase 5 slice 7): views, starts, completions, completion rate and
// drop-off per question over the last 7, 30 or 90 days (UTC), from stats_daily, which the
// jobs Worker fills from Analytics Engine once an hour. Forms and waitlists alike.
export default async function AnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ formId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) notFound();
  const days = analyticsRange((await searchParams).days);
  const found = await withWorkspace(async ({ db, workspace }) => {
    const form = await getForm(workspace.id, db, parsed.data);
    if (!form) return null;
    const [questions, stats, held] = await Promise.all([
      readLiveQuestions(workspace.id, db, form.id),
      readFormStats(workspace.id, db, form.id, rangeStart(new Date(), days)),
      extraResponses(db, workspace.id, workspace.plan),
    ]);
    return { form, questions, stats, stopped: held.stopped };
  });
  if (!found) notFound();
  const { form, questions, stats, stopped } = found;
  const funnel = formFunnel(questions ? { questions } : null, stats);
  const base = `/dashboard/forms/${form.id}/analytics`;

  return (
    <>
      <FormBar
        formId={form.id}
        name={form.name}
        kind={form.kind}
        state={formState(form.published !== null, stopped)}
        current="analytics"
      />
      <div className="mx-auto grid w-full max-w-6xl content-start gap-6 px-4 pt-6 pb-16 md:px-6 md:pt-8 xl:px-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid gap-1">
            <h2 className="font-display text-title font-extrabold">Analytics</h2>
            <p className="max-w-prose text-sm text-muted-foreground">
              Updated about once an hour; days run in UTC. Figures are approximate. The builder's
              preview and your visits through the dashboard's links are not counted.
            </p>
          </div>
          <nav
            aria-label="Period"
            className="flex gap-0.5 rounded-[9px] border border-border bg-card p-[3px]"
          >
            {ANALYTICS_RANGES.map((r) => (
              <Link
                key={r}
                href={r === 30 ? base : `${base}?days=${r}`}
                aria-current={r === days ? "page" : undefined}
                className={buttonVariants({
                  variant: r === days ? "secondary" : "ghost",
                  size: "sm",
                })}
              >
                {r} days
              </Link>
            ))}
          </nav>
        </div>

        {funnel.views === 0 && funnel.starts === 0 && funnel.completions === 0 ? (
          <EmptyState
            plant="pitcher"
            title={form.published ? "No visits yet" : "Not published yet"}
            description={
              form.published
                ? `Nobody has opened this form in the last ${days} days, or the next hourly update has not run yet.`
                : "Analytics start once the form is published and people open it."
            }
          />
        ) : (
          <Report funnel={funnel} days={days} />
        )}
      </div>
    </>
  );
}

function Report({ funnel, days }: { funnel: FormFunnel; days: AnalyticsRange }) {
  const figures = [
    { label: "Views", value: number.format(funnel.views) },
    { label: "Starts", value: number.format(funnel.starts) },
    { label: "Completions", value: number.format(funnel.completions) },
    {
      label: "Completion rate",
      value: funnel.completionRate === null ? "—" : percent.format(funnel.completionRate),
      hint: "Completions out of starts",
    },
  ];
  return (
    <>
      <dl aria-label={`Last ${days} days`} className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {figures.map((f) => (
          <div key={f.label} className="grid gap-1 rounded-xl border border-border bg-card p-4">
            <dt className="text-sm text-muted-foreground">{f.label}</dt>
            <dd className="font-display text-2xl font-extrabold tabular-nums">{f.value}</dd>
            {f.hint ? <dd className="text-xs text-muted-foreground">{f.hint}</dd> : null}
          </div>
        ))}
      </dl>

      <section aria-labelledby="drop-off" className="grid gap-3">
        <div className="grid gap-1">
          <h3 id="drop-off" className="font-display text-lg font-bold">
            Drop-off by question
          </h3>
          <p className="text-sm text-muted-foreground">
            “Left here” counts visitors who saw a question and did not get past it.
          </p>
        </div>
        {funnel.questions.length === 0 ? (
          <p className="text-sm text-muted-foreground">This form has no questions yet.</p>
        ) : (
          <div className="rounded-xl border border-border bg-card">
            <Table aria-label="Drop-off by question">
              <TableHeader>
                <TableRow className="border-divider hover:bg-transparent">
                  <TableHead className="px-4">Question</TableHead>
                  <TableHead className="px-4 text-right">Saw it</TableHead>
                  <TableHead className="px-4 text-right max-md:hidden">Went on</TableHead>
                  <TableHead className="w-[36%] px-4 max-md:w-auto">Left here</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {funnel.questions.map((q) => (
                  <TableRow key={q.id} className="border-divider hover:bg-transparent">
                    <TableCell className="px-4 py-3 whitespace-normal">
                      <span className={q.removed ? "text-muted-foreground" : "font-medium"}>
                        {q.label}
                      </span>
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right tabular-nums">
                      {number.format(q.seen)}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right tabular-nums max-md:hidden">
                      {number.format(q.passed)}
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <DropOff count={q.dropOff} rate={q.dropOffRate} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}

/** "3 · 12%" with a bar for the share; the bar is decoration, the text says it all. */
function DropOff({ count, rate }: { count: number; rate: number | null }) {
  if (rate === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex items-center gap-3">
      <span className="shrink-0 tabular-nums">
        {number.format(count)} · {percent.format(rate)}
      </span>
      <span
        aria-hidden
        className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-muted max-md:hidden"
      >
        <span
          className="block h-full rounded-full bg-foreground"
          style={{ width: `${rate * 100}%` }}
        />
      </span>
    </span>
  );
}
