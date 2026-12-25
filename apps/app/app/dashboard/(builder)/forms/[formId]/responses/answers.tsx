import { questionName } from "@papertwig/core/form-edit";
import { answerView } from "@papertwig/core/inbox";
import type { ResponseFile, ResponseRecord } from "@papertwig/db/submission";
import { cn } from "@papertwig/ui/lib/utils";
import { StarIcon } from "lucide-react";
import { TypeTile } from "./type-tile";

type Question = ResponseRecord["version"]["schema"]["questions"][number];

function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Answer({
  q,
  value,
  files,
}: {
  q: Question;
  value: unknown;
  files: ReadonlyMap<string, ResponseFile>;
}) {
  if (value === undefined) return <p className="font-normal text-muted-foreground">No answer</p>;
  if (q.type === "rating" && typeof value === "number") {
    return (
      <p className="flex flex-wrap items-center gap-0.5">
        <span className="sr-only">
          {value} of {q.scale}
        </span>
        {Array.from({ length: q.scale }, (_, i) => i + 1).map((n) => (
          <StarIcon
            key={n}
            aria-hidden
            className={cn("size-4", n <= value ? "fill-current" : "text-subtle-foreground")}
          />
        ))}
      </p>
    );
  }
  const view = answerView(q, value);
  if (view.kind === "text") return <p className="wrap-anywhere whitespace-pre-wrap">{view.text}</p>;
  if (view.kind === "lines") {
    return (
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5">
        {view.lines.map((l) => (
          <div key={l.label} className="contents">
            <dt className="font-normal text-muted-foreground">{l.label}</dt>
            <dd className="wrap-anywhere">{l.text}</dd>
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
              <>
                <a
                  href={`/dashboard/files/${id}`}
                  className="wrap-anywhere underline underline-offset-4"
                >
                  {file.name}
                </a>
                <span className="font-normal text-muted-foreground"> · {size(file.size)}</span>
              </>
            ) : (
              <span className="font-normal text-muted-foreground">File no longer stored</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Every question of the version they answered, in its order. "No answer" covers one they
 * skipped and one the form's logic never showed them. */
export function Answers({ r, columns }: { r: ResponseRecord; columns: 1 | 2 }) {
  const files = new Map(r.files.map((f) => [f.id, f]));
  return (
    <ol
      aria-label="Answers"
      className={cn("grid grid-cols-[minmax(0,1fr)] gap-x-8", columns === 2 && "xl:grid-cols-2")}
    >
      {r.version.schema.questions.map((q, i) => (
        <li
          key={q.id}
          className="grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-3 border-b border-divider py-3 text-sm"
        >
          <TypeTile type={q.type} />
          <div className="grid min-w-0 gap-1">
            <h4 className="pt-0.5 text-[0.8125rem] leading-snug wrap-anywhere text-muted-foreground">
              {i + 1}. {questionName(q)}
            </h4>
            <div className="min-w-0 font-medium">
              <Answer q={q} value={r.answers[q.id]} files={files} />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
