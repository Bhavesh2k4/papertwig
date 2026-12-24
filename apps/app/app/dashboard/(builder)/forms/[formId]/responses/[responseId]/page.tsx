import { canManageWorkspace, FormId } from "@papertwig/core";
import { type AnswerView, answerView } from "@papertwig/core/inbox";
import {
  FROM_RESPONSE_ERRORS,
  type ResponseFields,
  responseFields,
} from "@papertwig/core/testimonial-from-response";
import { getSubmission, type ResponseFile } from "@papertwig/db/submission";
import { responseTestimonial } from "@papertwig/db/testimonial-from-response";
import { Badge } from "@papertwig/ui/components/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@papertwig/ui/components/card";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withWorkspace } from "@/lib/server.ts";
import { MakeTestimonial } from "../make-testimonial";
import { ResponseActions } from "../response-actions";

export const metadata: Metadata = { title: "Response" };
export const dynamic = "force-dynamic";

const ResponseId = z.uuid();

const when = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "full",
  timeStyle: "short",
  timeZone: "UTC",
});

function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Answer({ view, files }: { view: AnswerView; files: Map<string, ResponseFile> }) {
  if (view.kind === "text") return <p className="whitespace-pre-wrap break-words">{view.text}</p>;
  if (view.kind === "lines") {
    return (
      <dl className="grid gap-1 sm:grid-cols-[auto_1fr] sm:gap-x-4">
        {view.lines.map((l) => (
          <div key={l.label} className="contents">
            <dt className="text-muted-foreground">{l.label}</dt>
            <dd className="break-words">{l.text}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <ul className="grid gap-1">
      {view.ids.map((id) => {
        const file = files.get(id);
        return (
          <li key={id}>
            {file ? (
              <a
                href={`/dashboard/files/${id}`}
                className="font-medium break-all underline underline-offset-4"
              >
                {file.name}
              </a>
            ) : (
              <span className="text-muted-foreground">File no longer stored</span>
            )}
            {file ? <span className="text-muted-foreground"> · {size(file.size)}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

// One response (Phase 3 slice 8), with the questions of the version the visitor answered.
// Its files open through /dashboard/files, which checks the owner and signs a link.
export default async function ResponsePage({
  params,
}: {
  params: Promise<{ formId: string; responseId: string }>;
}) {
  const raw = await params;
  const formId = FormId.safeParse(raw.formId);
  const id = ResponseId.safeParse(raw.responseId);
  if (!formId.success || !id.success) notFound();
  const { r, owner, made } = await withWorkspace(async ({ db, workspace }) => ({
    r: await getSubmission(workspace.id, db, formId.data, id.data),
    owner: canManageWorkspace(workspace.role),
    made: await responseTestimonial(workspace.id, db, formId.data, id.data),
  }));
  if (!r) notFound();

  const view = r.status === "spam" ? "spam" : "inbox";
  const list = `/dashboard/forms/${r.form.id}/responses${view === "spam" ? "?view=spam" : ""}`;
  const files = new Map(r.files.map((f) => [f.id, f]));
  const answered = r.version.schema.questions.filter((q) => Object.hasOwn(r.answers, q.id));
  const fields = responseFields(r.version.schema, r.answers);

  return (
    <div className="mx-auto grid w-full max-w-4xl content-start gap-6 px-4 pt-6 pb-16 md:px-6 md:pt-8">
      <header className="grid gap-3">
        <Link
          href={list}
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          <ArrowLeftIcon aria-hidden className="size-4" /> {view === "spam" ? "Spam" : "Inbox"}
        </Link>
        <div className="grid gap-1">
          <h1 className="font-display text-title font-extrabold break-words">
            Response to {r.form.name}
          </h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {when.format(r.createdAt)} UTC · version {r.version.number}
            {r.status === "spam" ? <Badge variant="outline">Spam</Badge> : null}
          </p>
        </div>
        <ResponseActions
          formName="response-actions"
          formId={r.form.id}
          view={view}
          ids={[r.id]}
          back={view}
          canDelete={owner}
        />
      </header>

      <Card variant="flat">
        <CardHeader>
          <CardTitle>
            <h2>Answers</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {answered.length === 0 ? (
            <p className="text-muted-foreground">No questions were answered.</p>
          ) : (
            <dl className="grid gap-5">
              {answered.map((q) => (
                <div key={q.id} className="grid gap-1">
                  <dt className="text-sm font-semibold">{q.label}</dt>
                  <dd>
                    <Answer view={answerView(q, r.answers[q.id])} files={files} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </CardContent>
      </Card>

      {view === "inbox" && fields.asked && made ? (
        <TestimonialCard
          formId={r.form.id}
          responseId={r.id}
          fields={fields}
          made={made.made}
          testimonials={`/dashboard/projects/${made.projectSlug}/testimonials`}
        />
      ) : null}

      <Values title="Variables" values={r.variables} />
      <Values title="Hidden fields" values={r.hidden} />
    </div>
  );
}

/** What came with the answers, by name; nothing when the form has none. */
function Values({ title, values }: { title: string; values: Record<string, string | number> }) {
  const rows = Object.entries(values);
  if (rows.length === 0) return null;
  return (
    <Card variant="flat">
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-2 sm:grid-cols-[auto_1fr] sm:gap-x-4">
          {rows.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="font-mono text-sm text-muted-foreground">{key}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/**
 * Slice 5b: a response whose version asked the Testimonial permission question can become
 * a testimonial, once, if it was ticked.
 */
function TestimonialCard({
  formId,
  responseId,
  fields,
  made,
  testimonials,
}: {
  formId: string;
  responseId: string;
  fields: ResponseFields;
  made: boolean;
  testimonials: string;
}) {
  const link = (
    <Link href={testimonials} className="font-medium underline underline-offset-4">
      Open Testimonials
    </Link>
  );
  return (
    <Card variant="flat">
      <CardHeader>
        <CardTitle>
          <h2>Testimonial</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {made ? (
          <p role="status">
            {FROM_RESPONSE_ERRORS.already} {link}
          </p>
        ) : fields.consented ? (
          <>
            <p className="text-muted-foreground">
              They gave permission to publish their answers as a testimonial.
            </p>
            <MakeTestimonial formId={formId} responseId={responseId} fields={fields} />
          </>
        ) : (
          <p className="text-muted-foreground">{FROM_RESPONSE_ERRORS.noConsent}</p>
        )}
      </CardContent>
    </Card>
  );
}
