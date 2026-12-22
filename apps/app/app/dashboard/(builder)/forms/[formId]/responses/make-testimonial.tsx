"use client";

import type {
  ResponseChoice,
  ResponseField,
  ResponseFields,
} from "@papertwig/core/testimonial-from-response";
import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@papertwig/ui/components/dialog";
import { Label } from "@papertwig/ui/components/label";
import { MessageSquareQuoteIcon } from "lucide-react";
import { useActionState, useEffect, useId, useState } from "react";
import { NativeSelect } from "../../../../(app)/forms/native-select";
import { FormError } from "../../../../form-error";
import { initialState } from "../../../../form-state";
import { makeTestimonialAction } from "./testimonial-actions";

// A response made into a testimonial (Phase 8 slice 5b): the owner picks which answers are
// the words, name, optional role and rating; each shows exactly as it will be used, never
// edited. The server checks the permission and the picks again.

const FIELDS: { key: ResponseField; label: string; missing: string }[] = [
  { key: "text", label: "Their words", missing: "This response has no text answer to use." },
  { key: "name", label: "Their name", missing: "This response has no name to use." },
  { key: "role", label: "Their role (optional)", missing: "" },
  {
    key: "rating",
    label: "Rating",
    missing: "This response has no 5-star rating answer, so there is no rating to show.",
  },
];

const shown = (field: ResponseField, c: ResponseChoice) =>
  field === "rating" ? `${c.value} of 5 stars` : c.value;

export function MakeTestimonial({
  formId,
  responseId,
  fields,
}: {
  formId: string;
  responseId: string;
  fields: ResponseFields;
}) {
  const [state, action, pending] = useActionState(makeTestimonialAction, initialState);
  const [open, setOpen] = useState(false);
  const [picks, setPicks] = useState<Partial<Record<ResponseField, string>>>(fields.guess);
  const id = useId();
  useEffect(() => {
    if (state.status === "done") setOpen(false);
  }, [state]);
  const missing = FIELDS.filter((f) => f.key !== "role" && fields.choices[f.key].length === 0);
  const chosen = (f: ResponseField) =>
    fields.choices[f].find((c) => c.questionId === picks[f]) ?? null;
  const ready = missing.length === 0 && chosen("text") && chosen("name") && chosen("rating");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" className="w-fit" />}>
        <MessageSquareQuoteIcon aria-hidden />
        Make a testimonial
      </DialogTrigger>
      <DialogContent>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="formId" value={formId} />
          <input type="hidden" name="responseId" value={responseId} />
          <DialogHeader>
            <DialogTitle>Make a testimonial</DialogTitle>
            <DialogDescription>
              Choose which of their answers to use. They are used exactly as they wrote them. It
              waits for your approval in Testimonials.
            </DialogDescription>
          </DialogHeader>
          {FIELDS.map((f) => {
            const list = fields.choices[f.key];
            const pick = chosen(f.key);
            if (list.length === 0) {
              return f.key === "role" ? null : (
                <p key={f.key} className="text-sm text-destructive">
                  {f.missing}
                </p>
              );
            }
            return (
              <div key={f.key} className="grid gap-2">
                <Label htmlFor={`${id}-${f.key}`}>{f.label}</Label>
                <NativeSelect
                  id={`${id}-${f.key}`}
                  name={f.key}
                  value={picks[f.key] ?? ""}
                  onChange={(e) => setPicks({ ...picks, [f.key]: e.currentTarget.value })}
                >
                  <option value="">{f.key === "role" ? "None" : "Choose…"}</option>
                  {list.map((c) => (
                    <option key={c.questionId} value={c.questionId}>
                      {c.label}
                    </option>
                  ))}
                </NativeSelect>
                {pick ? (
                  <p className="max-h-32 overflow-y-auto rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-line break-words">
                    {shown(f.key, pick)}
                  </p>
                ) : null}
              </div>
            );
          })}
          {state.status === "error" ? <FormError message={state.message} /> : null}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending || !ready} aria-busy={pending}>
              {pending ? "Making…" : "Make testimonial"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
