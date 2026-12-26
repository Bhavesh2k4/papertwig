"use client";

import type {
  ResponseChoice,
  ResponseField,
  ResponseFields,
} from "@papertwig/core/testimonial-from-response";
import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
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
// the words (one or several), name, optional role and optional rating; each shows exactly as
// it will be used, never edited. The server checks the permission and the picks again.

type OneAnswer = Exclude<ResponseField, "text">;
const FIELDS: { key: OneAnswer; label: string; missing?: string }[] = [
  { key: "name", label: "Their name", missing: "This response has no name to use." },
  { key: "role", label: "Their role (optional)" },
  { key: "rating", label: "Rating (optional)" },
];

const shown = (field: OneAnswer, c: ResponseChoice) =>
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
  const [picks, setPicks] = useState<Partial<Record<OneAnswer, string>>>(fields.guess);
  const [words, setWords] = useState(fields.guess.text ?? []);
  const id = useId();
  useEffect(() => {
    if (state.status === "done") setOpen(false);
  }, [state]);
  const chosen = (f: OneAnswer) => fields.choices[f].find((c) => c.questionId === picks[f]) ?? null;
  const ready = words.length > 0 && chosen("name") !== null;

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
          <Words choices={fields.choices.text} picked={words} onPick={setWords} />
          {FIELDS.map((f) => {
            const list = fields.choices[f.key];
            const pick = chosen(f.key);
            if (list.length === 0) {
              return f.missing ? (
                <p key={f.key} className="text-sm text-destructive">
                  {f.missing}
                </p>
              ) : null;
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
                  <option value="">{f.missing ? "Choose…" : "None"}</option>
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

/** Their words: tick one answer or several, each its own paragraph in the form's order. */
function Words({
  choices,
  picked,
  onPick,
}: {
  choices: ResponseChoice[];
  picked: string[];
  onPick: (ids: string[]) => void;
}) {
  const id = useId();
  if (choices.length === 0) {
    return <p className="text-sm text-destructive">This response has no text answer to use.</p>;
  }
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Their words</legend>
      <div className="grid max-h-64 gap-3 overflow-y-auto rounded-lg border border-border p-3">
        {choices.map((c) => (
          <label
            key={c.questionId}
            htmlFor={`${id}-${c.questionId}`}
            className="flex items-start gap-3 text-sm"
          >
            <Checkbox
              id={`${id}-${c.questionId}`}
              name="text"
              value={c.questionId}
              checked={picked.includes(c.questionId)}
              onCheckedChange={(on) =>
                onPick(on ? [...picked, c.questionId] : picked.filter((id) => id !== c.questionId))
              }
            />
            <span className="grid min-w-0 gap-0.5">
              <span className="font-medium wrap-anywhere">{c.label}</span>
              <span className="whitespace-pre-line text-muted-foreground wrap-anywhere">
                {c.value}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
