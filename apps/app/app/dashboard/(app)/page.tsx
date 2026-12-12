import { parseHomeRange, rangeStart, timeAgo } from "@papertwig/core/dashboard";
import { countResponsesSince, formResponseStats, latestResponses } from "@papertwig/db/activity";
import { listForms } from "@papertwig/db/form";
import type { Metadata } from "next";
import Link from "next/link";
import { withWorkspace } from "@/lib/server.ts";
import { Greeting } from "../greeting";
import { toolItems } from "../nav";
import { RangeSelect } from "../range-select";
import { ToolTile } from "../tool-tile";

export const metadata: Metadata = { title: "Home" };
export const dynamic = "force-dynamic";

const number = new Intl.NumberFormat("en-GB");

type ToolSummary = { count: number; unit: string; note: string };

export default async function DashboardHome({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const range = parseHomeRange((await searchParams).range);
  const now = new Date();
  const data = await withWorkspace(async ({ db, user, workspace }) => {
    const [forms, stats, latest, responses] = await Promise.all([
      listForms(workspace.id, db),
      formResponseStats(workspace.id, db),
      latestResponses(workspace.id, db, 6),
      countResponsesSince(workspace.id, db, rangeStart(range, now)),
    ]);
    return { name: user.name, forms, stats, latest, responses };
  });

  // Busiest form over all time; the range applies to the count beside it.
  const busiest = data.forms
    .map((f) => ({ name: f.name, n: data.stats.get(f.id)?.responses ?? 0 }))
    .sort((a, b) => b.n - a.n)[0];
  const summaries: Partial<Record<string, ToolSummary>> = {
    forms: {
      count: data.responses,
      unit: data.responses === 1 ? "response" : "responses",
      note:
        data.forms.length === 0
          ? "No forms yet"
          : busiest && busiest.n > 0
            ? `${busiest.name} is your busiest form`
            : "No responses yet",
    },
  };

  return (
    <>
      <header>
        <h1 className="font-display text-2xl font-extrabold tracking-[-0.035em] md:text-title">
          <Greeting name={data.name} />
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Here's what came in across your tools <RangeSelect value={range} />.
        </p>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
        <section
          aria-labelledby="latest"
          className="overflow-hidden rounded-xl border border-border bg-card"
        >
          <div className="flex items-center px-[18px] py-3.5">
            <h2 id="latest" className="text-sm font-semibold">
              Latest activity
            </h2>
          </div>
          {data.latest.length === 0 ? (
            <p className="border-t border-divider px-[18px] py-6 text-sm text-muted-foreground">
              Nothing yet. New responses show up here.
            </p>
          ) : (
            <ul>
              {data.latest.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center gap-3 border-t border-divider px-[18px] py-3"
                >
                  <ToolTile tool="forms" size="md" />
                  <span className="min-w-0 truncate text-sm">
                    <b className="font-semibold">{r.email ?? "Someone"}</b> answered{" "}
                    <Link
                      href={`/dashboard/forms/${r.formId}/responses/${r.id}`}
                      className="text-muted-foreground underline-offset-4 hover:underline"
                    >
                      {r.formName}
                    </Link>
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-subtle-foreground">
                    {timeAgo(r.createdAt, now)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="your-tools"
          className="overflow-hidden rounded-xl border border-border bg-card"
        >
          <h2 id="your-tools" className="px-[18px] py-3.5 text-sm font-semibold">
            Your tools
          </h2>
          <ul>
            {toolItems.map((item) => {
              const s = summaries[item.tool];
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="flex items-center gap-3 border-t border-divider px-[18px] py-3 transition-colors outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <ToolTile tool={item.tool} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{item.label}</span>
                      <span className="block truncate text-xs text-subtle-foreground">
                        {s ? s.note : "Coming soon"}
                      </span>
                    </span>
                    {s ? (
                      <span className="shrink-0 text-right">
                        <span className="block font-display text-xl leading-none font-extrabold tracking-[-0.03em] tabular-nums">
                          {number.format(s.count)}
                        </span>
                        <span className="text-xs text-muted-foreground">{s.unit}</span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </>
  );
}
