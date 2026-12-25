import type { Question } from "@papertwig/core";
import { questionName } from "@papertwig/core/form-edit";
import { type FormFunnel, type FunnelQuestion, mostLeft } from "@papertwig/core/form-events";
import { type Figure, percent, type visitFigures } from "@papertwig/core/overview";
import { cn } from "@papertwig/ui/lib/utils";
import { MinusIcon } from "lucide-react";
import type { ReactNode } from "react";
import { FigureChange } from "../../../../figure-change";
import { SparkLine } from "../../../../spark-line";
import { TypeTile } from "../responses/type-tile";

const number = new Intl.NumberFormat("en-GB");

/** "12%", or "<1%" for a few of many. */
const share = (part: number, whole: number) =>
  part > 0 && part / whole < 0.01 ? "<1%" : `${percent(part, whole) ?? 0}%`;

// The report's two sides: the numbers, which stay in view, and the form itself, each question
// filled as far as the people who saw it. Everyone who opens the form sees its first question,
// so the bars are out of the visits, not the starts.
export function Report({
  figures: { visits, started, finished },
  funnel,
  questions,
}: {
  figures: ReturnType<typeof visitFigures>;
  funnel: FormFunnel;
  questions: readonly Question[];
}) {
  const live = new Map(questions.map((q) => [q.id, q]));
  const most = mostLeft(funnel.questions);
  // Never under a question's own count: a browser can block some events and not others.
  const all = Math.max(1, funnel.views, funnel.completions, ...funnel.questions.map((q) => q.seen));
  const row = (q: FunnelQuestion, i: number) => {
    const asked = live.get(q.id);
    return (
      <Row
        key={q.id}
        name={asked ? `${i + 1}. ${questionName(asked)}` : q.label}
        icon={
          asked ? (
            <TypeTile type={asked.type} className="relative" />
          ) : (
            <span className="relative grid size-6 shrink-0 place-items-center rounded-[4px] bg-muted">
              <MinusIcon aria-hidden className="size-3.5" />
            </span>
          )
        }
        people={q.seen}
        all={all}
        left={{ count: q.dropOff, rate: share(q.dropOff, q.seen), most: most.has(q.id) }}
      />
    );
  };
  return (
    <div className="grid lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="border-border max-lg:border-b lg:border-r">
        <dl className="lg:sticky lg:top-0 sm:max-lg:grid sm:max-lg:grid-cols-3">
          <Total label="Visits" note="Opened the form" figure={visits} />
          <Total
            label="Started"
            note={of(funnel.starts, funnel.views, "visits")}
            figure={started}
          />
          <Total
            label="Finished"
            note={of(funnel.completions, funnel.starts, "those who started")}
            figure={finished}
          />
        </dl>
      </div>
      <section aria-labelledby="how-far" className="min-w-0 p-[18px] lg:p-6">
        <div className="flex items-baseline justify-between gap-3 pb-3">
          <h3 id="how-far" className="text-sm font-semibold">
            Who got how far
          </h3>
          <span aria-hidden className="text-[0.8125rem] text-muted-foreground">
            Left here
          </span>
        </div>
        {funnel.questions.length === 0 ? (
          <p className="text-sm text-muted-foreground">This form has no questions yet.</p>
        ) : (
          <ol aria-label="Who got how far" className="grid gap-1">
            {funnel.questions.filter((q) => !q.removed).map(row)}
            <Row name="Finished" people={funnel.completions} all={all} />
            {funnel.questions.filter((q) => q.removed).map(row)}
          </ol>
        )}
      </section>
    </div>
  );
}

/** "67% of visits"; nothing to compare with says nothing. */
const of = (part: number, whole: number, what: string) =>
  whole === 0 ? null : `${share(part, whole)} of ${what}`;

function Total({ label, note, figure }: { label: string; note: string | null; figure: Figure }) {
  return (
    <div className="border-border pt-[18px] max-sm:not-first:border-t sm:max-lg:not-first:border-l lg:border-b">
      <dt className="px-[18px] text-[0.8125rem] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 flex items-baseline gap-2 px-[18px]">
        <span className="text-[1.75rem] leading-tight font-semibold tracking-[-0.02em] tabular-nums">
          {number.format(figure.now ?? 0)}
        </span>
        <FigureChange figure={figure} />
      </dd>
      <dd className="mt-0.5 min-h-4 px-[18px] text-xs text-subtle-foreground">{note}</dd>
      <dd aria-hidden className="mt-3 h-10 lg:h-16">
        <SparkLine days={figure.days} />
      </dd>
    </div>
  );
}

/** A step of the form: how many got there, as a fill behind its name, and how many left. */
function Row({
  name,
  icon,
  people,
  all,
  left,
}: {
  name: string;
  icon?: ReactNode;
  people: number;
  all: number;
  left?: { count: number; rate: string; most: boolean };
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-3">
      <span
        className={cn(
          "relative flex h-9 min-w-0 items-center gap-2.5 overflow-hidden rounded-[2px] bg-background px-1.5 text-sm",
          !icon && "pl-3 font-semibold",
        )}
      >
        <span
          aria-hidden
          className={cn("absolute inset-y-0 left-0", icon ? "bg-tool-tint" : "bg-tool-soft")}
          style={{ width: `${(people / all) * 100}%` }}
        />
        {icon}
        <span className="relative min-w-0 flex-1 truncate" title={name}>
          {name}
        </span>
        <span className="relative pr-1 text-[0.8125rem] font-medium tabular-nums">
          {number.format(people)}
          <span className="sr-only"> people</span>
        </span>
      </span>
      {left ? (
        <span
          className={cn(
            "flex justify-between rounded-[2px] px-2 py-1 text-[0.8125rem] tabular-nums",
            left.most ? "bg-orange-100 font-semibold" : "text-muted-foreground",
          )}
        >
          <span>
            {number.format(left.count)}
            <span className="sr-only"> left here,</span>
          </span>{" "}
          <span>{left.rate}</span>
        </span>
      ) : null}
    </li>
  );
}
