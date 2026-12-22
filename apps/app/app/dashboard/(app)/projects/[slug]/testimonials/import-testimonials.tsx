"use client";

import { ADD_TESTIMONIAL_ERRORS } from "@papertwig/core/testimonial";
import { IMPORT_ERRORS, IMPORT_MAX_BYTES } from "@papertwig/core/testimonial-import";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { NOT_SENT, Permission, send } from "./own-testimonials";

// A CSV of testimonials the owner already has (Phase 8 slice 2): posted to the import route
// (lib/testimonial-add.ts), which checks every row (core testimonial-import.ts). The size
// and the tick are checked here only to save a wasted upload.

/** A CSV of testimonials, all or none, each row checked. */
export function ImportTestimonialsForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const id = useId();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const [rows, setRows] = useState<string[]>([]);
  const [stored, setStored] = useState<number | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const form = new FormData(e.currentTarget);
    const file = form.get("file");
    setStored(null);
    setRows([]);
    if (!(file instanceof File) || file.size === 0) return setMessage(IMPORT_ERRORS.file);
    if (file.size > IMPORT_MAX_BYTES) return setMessage(IMPORT_ERRORS.tooBig);
    if (form.get("permission") !== "yes") return setMessage(ADD_TESTIMONIAL_ERRORS.permission);
    form.set("importKey", key);
    setSending(true);
    setMessage(undefined);
    const body = await send(`/api/projects/${projectId}/testimonials/import`, form);
    setSending(false);
    if (body?.ok === true && typeof body.stored === "number") {
      setStored(body.stored);
      setKey(crypto.randomUUID());
      router.refresh();
      return;
    }
    setMessage(typeof body?.message === "string" ? body.message : NOT_SENT);
    setRows(
      Array.isArray(body?.problems) ? body.problems.filter((p) => typeof p === "string") : [],
    );
  };

  return (
    // Keyed as the add's form: the next file needs its own tick.
    <form
      key={key}
      onSubmit={submit}
      noValidate
      className="grid gap-4"
      aria-label="Import testimonials"
    >
      <p className="text-sm text-muted-foreground">
        A CSV file whose first row names the columns <code>name</code>, <code>text</code> and{" "}
        <code>rating</code> (1 to 5), and <code>role</code> if you have it. Up to 1,000 rows and 2
        MB, saved as CSV UTF-8. Photos can't be imported; each shows its initials.
      </p>
      {message ? (
        <div
          role="alert"
          className="grid gap-2 rounded-lg border border-destructive/40 p-3 text-sm"
        >
          <p className="font-medium text-destructive">{message}</p>
          {rows.length > 0 ? (
            <ul className="grid list-disc gap-1 pl-5" data-testid="import-problems">
              {rows.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-file`}>CSV file</Label>
        <Input
          id={`${id}-file`}
          name="file"
          type="file"
          accept=".csv,text/csv"
          required
          className="h-auto py-2"
        />
      </div>
      <Permission
        id={id}
        text="I have permission from each person in this file to publish their testimonial."
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={sending} aria-busy={sending}>
          {sending ? "Importing…" : "Import"}
        </Button>
        {stored !== null && !sending ? (
          <p role="status" className="text-sm text-muted-foreground">
            {`Imported ${stored.toLocaleString("en-US")} ${stored === 1 ? "testimonial" : "testimonials"}. They wait for your approval.`}
          </p>
        ) : null}
      </div>
    </form>
  );
}
