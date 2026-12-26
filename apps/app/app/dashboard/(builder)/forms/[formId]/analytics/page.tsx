import { FormId } from "@papertwig/core";
import {
  ANALYTICS_RANGES,
  analyticsRange,
  formFunnel,
  rangeStart,
} from "@papertwig/core/form-events";
import { lastDays, visitFigures } from "@papertwig/core/overview";
import { extraResponses } from "@papertwig/db/extra-responses";
import { closedForms, getForm } from "@papertwig/db/form";
import { readFormStats, readLiveQuestions } from "@papertwig/db/form-stats";
import { buttonVariants } from "@papertwig/ui/components/button";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withWorkspace } from "@/lib/server.ts";
import { formState } from "../../../../status-dot";
import { HelpTip } from "../builder/controls";
import { FormBar } from "../form-bar";
import { optionLook, switchLook } from "../switch-look";
import { Report } from "./report";

export const metadata: Metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

// A form's analytics (Phase 5 slice 7; owner's pick, 2026-12-25): visits, starts and finishes
// with the period before, and how far people got, over the last 7, 30 or 90 days (UTC). From
// stats_daily, which the jobs Worker fills from Analytics Engine once an hour. Forms and
// waitlists alike.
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
  const now = new Date();
  const found = await withWorkspace(async ({ db, workspace }) => {
    const form = await getForm(workspace.id, db, parsed.data);
    if (!form) return null;
    const [questions, stats, held, closed] = await Promise.all([
      readLiveQuestions(workspace.id, db, form.id),
      // The period before too, for the change beside each number.
      readFormStats(workspace.id, db, form.id, lastDays(now, days * 2)[0] ?? ""),
      extraResponses(db, workspace.id, workspace.plan),
      closedForms(workspace.id, db),
    ]);
    return { form, questions, stats, closed: held.stopped || closed.has(form.id) };
  });
  if (!found) notFound();
  const { form, questions, stats, closed } = found;
  const from = rangeStart(now, days);
  const funnel = formFunnel(
    questions ? { questions } : null,
    stats.filter((d) => d.day >= from),
  );
  const base = `/dashboard/forms/${form.id}/analytics`;
  const none = funnel.views === 0 && funnel.starts === 0 && funnel.completions === 0;

  return (
    <>
      <FormBar
        formId={form.id}
        name={form.name}
        kind={form.kind}
        state={formState(form.published !== null, closed)}
        current="analytics"
      />
      <div className="mx-auto w-full max-w-[1120px] px-4 pt-6 pb-16 md:px-8 md:pt-8">
        <h2 className="sr-only">Analytics</h2>
        {/* Clipped, not hidden, so the numbers can stay in view beside a long form. */}
        <div data-tool="forms" className="overflow-clip rounded-sm border border-border bg-card">
          <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b border-border bg-background px-[18px] py-2.5">
            <nav aria-label="Period" className={switchLook}>
              {ANALYTICS_RANGES.map((r) => (
                <Link
                  key={r}
                  href={r === 30 ? base : `${base}?days=${r}`}
                  aria-current={r === days ? "page" : undefined}
                  className={optionLook}
                >
                  {r} days
                </Link>
              ))}
            </nav>
            <p className="flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
              Updated every hour
              <HelpTip label="these numbers">
                Your own visits and previews are not counted. Some browsers block counting, so the
                numbers are approximate.
              </HelpTip>
            </p>
          </div>
          {none ? (
            <EmptyState
              plant="pitcher"
              className="rounded-none border-0"
              title={form.published ? "No visits yet" : "Not published yet"}
              description={
                form.published
                  ? `Nobody opened this form in the last ${days} days. A new visit takes up to an hour to show.`
                  : "Publish the form, then share its link."
              }
              action={
                <Link
                  href={`/dashboard/forms/${form.id}?tab=share`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Share the form
                </Link>
              }
            />
          ) : (
            <Report
              figures={visitFigures(now, days, stats)}
              funnel={funnel}
              questions={questions ?? []}
            />
          )}
        </div>
      </div>
    </>
  );
}
