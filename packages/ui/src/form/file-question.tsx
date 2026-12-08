"use client";

// Loaded only on forms with a file question (ARCHITECTURE.md, performance budgets).
// The browser checks count and size to save the visitor a wasted upload; the pages
// Worker checks them again, and the type from the file's own bytes (slice 6). `accept`
// is only a hint to the file picker. SVG and HTML are never offered.
import type { FileKind } from "@papertwig/core/form-rules";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "cn";
import { FileIcon, UploadIcon, XIcon } from "lucide-react";
import { useState } from "react";
import type { QuestionProps } from "./types";

const ACCEPT: Record<FileKind, string> = {
  image: "image/png,image/jpeg,image/gif,image/webp",
  pdf: "application/pdf",
  document: ".doc,.docx,.odt,.rtf,.txt",
};

const MB = 2 ** 20;
const size = (bytes: number) =>
  bytes >= MB ? `${Math.round((bytes / MB) * 10) / 10} MB` : `${Math.ceil(bytes / 1024)} KB`;

type Stored = { id: string; name: string };

export default function FileQuestion({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
  upload,
}: QuestionProps<"file_upload">) {
  const ids = Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const files: Stored[] = ids.map((id, i) => ({ id, name: names[id] ?? `File ${i + 1}` }));
  const room = q.maxFiles - files.length;

  const add = async (picked: File[]) => {
    const problems: string[] = [];
    if (!upload) {
      setMessage("Files cannot be uploaded here yet.");
      return;
    }
    if (picked.length > room)
      problems.push(`You can add ${room} more file${room === 1 ? "" : "s"}.`);
    const fits = picked.slice(0, Math.max(room, 0)).filter((f) => {
      if (f.size <= q.maxFileBytes) return true;
      problems.push(`${f.name} is over ${size(q.maxFileBytes)}.`);
      return false;
    });
    setBusy(true);
    const added: Stored[] = [];
    for (const f of fits) {
      const result = await upload(q.id, f);
      if (result.ok) added.push({ id: result.id, name: f.name });
      else problems.push(`${f.name}: ${result.message}`);
    }
    setBusy(false);
    setNames((n) => ({ ...n, ...Object.fromEntries(added.map((a) => [a.id, a.name])) }));
    if (added.length > 0) onChange([...ids, ...added.map((a) => a.id)]);
    setMessage(problems.join(" "));
  };

  return (
    <div className="grid max-w-md gap-3">
      {files.length > 0 ? (
        <ul className="grid gap-2">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-input bg-card py-1 pr-1 pl-3"
            >
              <FileIcon aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                aria-label={`Remove ${f.name}`}
                onClick={() => onChange(ids.filter((id) => id !== f.id))}
              >
                <XIcon aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {room > 0 ? (
        <label
          className={cn(
            buttonVariants({ variant: "outline" }),
            "h-11 cursor-pointer justify-self-start has-focus-visible:ring-3 has-focus-visible:ring-ring has-focus-visible:ring-offset-2",
            busy && "pointer-events-none opacity-60",
          )}
        >
          <UploadIcon aria-hidden />
          {busy ? "Uploading…" : files.length > 0 ? "Add another file" : "Choose a file"}
          <input
            id={inputId}
            type="file"
            className="sr-only"
            multiple={room > 1}
            accept={q.kinds.map((k) => ACCEPT[k]).join(",")}
            disabled={busy}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              e.target.value = "";
              void add(picked);
            }}
          />
        </label>
      ) : null}
      <p className="text-sm text-muted-foreground">
        Up to {q.maxFiles} file{q.maxFiles === 1 ? "" : "s"}, {size(q.maxFileBytes)} each.
      </p>
      <p aria-live="polite" className="text-sm text-destructive">
        {message}
      </p>
    </div>
  );
}
