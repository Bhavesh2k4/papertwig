import { responseLines } from "@papertwig/core/inbox";
import {
  FROM_RESPONSE_ERRORS,
  type ResponseFields,
  responseFields,
} from "@papertwig/core/testimonial-from-response";
import type { ResponseRecord } from "@papertwig/db/submission";
import type { responseTestimonial } from "@papertwig/db/testimonial-from-response";
import { buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { LocalTime } from "../../../../local-time";
import { Answers } from "./answers";
import { MakeTestimonial } from "./make-testimonial";
import { ResponseActions } from "./response-actions";

type Made = Awaited<ReturnType<typeof responseTestimonial>>;

// One response, opened beside the list or over the table: the questions of the version they
// answered, then what came with it. Its files open through /dashboard/files, which checks the
// owner and signs a link.
export function Opened({
  r,
  made,
  columns,
  back,
  prev,
  next,
}: {
  r: ResponseRecord;
  made: Made;
  columns: 1 | 2;
  /** The way back to the list, on a phone. */
  back?: ReactNode;
  prev: string | null;
  next: string | null;
}) {
  const { questions } = r.version.schema;
  const answered = questions.filter((q) => r.answers[q.id] !== undefined).length;
  const fields = responseFields(r.version.schema, r.answers);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {back}
      {/* Over the table, the panel's own close button sits in the corner. */}
      <header className={cn("flex items-start gap-3", columns === 1 && "pr-8")}>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold wrap-anywhere">
            {responseLines(questions, r.answers).who ?? "No answers"}
          </h3>
          <p className="text-[0.8125rem] text-muted-foreground tabular-nums">
            <LocalTime at={r.createdAt} show="dateTime" /> · {answered} of {questions.length}{" "}
            answered
          </p>
        </div>
        <nav aria-label="Response" className="flex gap-1.5">
          <Step href={prev} label="Previous response">
            <ChevronUpIcon aria-hidden />
          </Step>
          <Step href={next} label="Next response">
            <ChevronDownIcon aria-hidden />
          </Step>
        </nav>
      </header>
      <Answers r={r} columns={columns} />
      <Values title="Variables" values={r.variables} />
      <Values title="Hidden fields" values={r.hidden} />
      {r.status === "accepted" && fields.asked && made ? (
        <Testimonial r={r} fields={fields} made={made} />
      ) : null}
      <ResponseActions ids={[r.id]} />
    </div>
  );
}

function Step({
  href,
  label,
  children,
}: {
  href: string | null;
  label: string;
  children: ReactNode;
}) {
  const look = buttonVariants({ variant: "outline", size: "icon-sm" });
  return href ? (
    <Link href={href} scroll={false} aria-label={label} className={look}>
      {children}
    </Link>
  ) : (
    <span aria-hidden className={cn(look, "opacity-40")}>
      {children}
    </span>
  );
}

/** What came with the answers, by name; nothing when the form has none. */
function Values({ title, values }: { title: string; values: Record<string, string | number> }) {
  const rows = Object.entries(values);
  if (rows.length === 0) return null;
  return (
    <section aria-label={title} className="grid gap-2 text-sm">
      <h4 className="text-[0.8125rem] text-muted-foreground">{title}</h4>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        {rows.map(([key, value]) => (
          <div key={key} className="contents">
            <dt className="font-mono text-[0.8125rem] text-muted-foreground">{key}</dt>
            <dd className="font-medium wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Phase 8 slice 5b: a response whose version asked the Testimonial permission question can
 * become a testimonial, once, if it was ticked.
 */
function Testimonial({
  r,
  fields,
  made,
}: {
  r: ResponseRecord;
  fields: ResponseFields;
  made: NonNullable<Made>;
}) {
  return (
    <section aria-label="Testimonial" className="grid gap-2 text-sm">
      <h4 className="text-[0.8125rem] text-muted-foreground">Testimonial</h4>
      {made.made ? (
        <p role="status">
          {FROM_RESPONSE_ERRORS.already}{" "}
          <Link
            href={`/dashboard/projects/${made.projectSlug}/testimonials`}
            className="font-medium underline underline-offset-4"
          >
            Open Testimonials
          </Link>
        </p>
      ) : fields.consented ? (
        <>
          <p>They gave permission to publish their answers as a testimonial.</p>
          <MakeTestimonial formId={r.form.id} responseId={r.id} fields={fields} />
        </>
      ) : (
        <p>{FROM_RESPONSE_ERRORS.noConsent}</p>
      )}
    </section>
  );
}
