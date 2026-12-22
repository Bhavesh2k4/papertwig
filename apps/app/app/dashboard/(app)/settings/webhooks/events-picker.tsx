"use client";

import {
  WEBHOOK_ERRORS,
  WEBHOOK_EVENT,
  WEBHOOK_EVENT_LABELS,
  WEBHOOK_EVENTS,
  type WebhookEventName,
} from "@papertwig/core/webhook-rules";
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
import { Switch } from "@papertwig/ui/components/switch";
import { useId, useState } from "react";
import { FormError } from "../../../form-error";
import { setWebhookFormsAction } from "./actions";

export type PickableForm = { id: string; name: string; projectName: string };

// What each event is, under its name in the dialog.
const EVENT_HINTS: Record<WebhookEventName, string> = {
  "form.response.created": "Each new response to a form or waitlist.",
  "feedback.idea.created": "An idea submitted to a board, or one you add for a customer.",
  "feedback.idea.status_changed": "Approved, declined, merged, planned, started or shipped.",
  "feedback.comment.created": "A comment once it shows on the board.",
  "feedback.post.published": "A changelog post, the first time it is published.",
};

// Mounted only while the dialog is open, so each opening starts from what is saved.
function EventsChoice({
  id,
  forms,
  events: savedEvents,
  allForms: savedAll,
  formIds: savedIds,
  onDone,
}: {
  id: string;
  forms: PickableForm[];
  events: WebhookEventName[];
  allForms: boolean;
  formIds: string[];
  onDone: () => void;
}) {
  const [events, setEvents] = useState(() => new Set(savedEvents));
  const [allForms, setAllForms] = useState(savedAll);
  const [chosen, setChosen] = useState(() => new Set(savedIds));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const switchId = useId();

  const toggleEvent = (event: WebhookEventName, on: boolean) =>
    setEvents((prev) => {
      const next = new Set(prev);
      if (on) next.add(event);
      else next.delete(event);
      return next;
    });

  const toggle = (formId: string, on: boolean) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(formId);
      else next.delete(formId);
      return next;
    });

  const save = async () => {
    setBusy(true);
    setError(undefined);
    const formIds = forms.filter((f) => chosen.has(f.id)).map((f) => f.id);
    const picked = WEBHOOK_EVENTS.filter((e) => events.has(e));
    if (picked.length === 0) {
      setBusy(false);
      return setError(WEBHOOK_ERRORS.noEvents);
    }
    const result = await setWebhookFormsAction({ id, events: picked, allForms, formIds }).catch(
      () => null,
    );
    setBusy(false);
    if (!result) return setError(WEBHOOK_ERRORS.saveFailed);
    if (!result.ok) return setError(result.message);
    onDone();
  };

  return (
    <div className="grid gap-4">
      <FormError message={error} />
      <fieldset className="grid gap-0.5">
        <legend className="mb-1 text-sm font-medium">Events</legend>
        {WEBHOOK_EVENTS.map((e) => (
          <Label
            key={e}
            className="flex min-h-11 items-center gap-3 rounded-md px-2.5 py-1 font-normal hover:bg-muted"
          >
            <Checkbox
              checked={events.has(e)}
              onCheckedChange={(c) => toggleEvent(e, c === true)}
              aria-labelledby={`${switchId}-${e}`}
              aria-describedby={`${switchId}-${e}-hint`}
            />
            <span className="grid min-w-0">
              <span id={`${switchId}-${e}`}>{WEBHOOK_EVENT_LABELS[e]}</span>
              <span id={`${switchId}-${e}-hint`} className="text-xs text-muted-foreground">
                {EVENT_HINTS[e]}
              </span>
            </span>
          </Label>
        ))}
      </fieldset>
      {events.has(WEBHOOK_EVENT) ? (
        <FormsChoice
          switchId={switchId}
          forms={forms}
          allForms={allForms}
          setAllForms={setAllForms}
          chosen={chosen}
          toggle={toggle}
        />
      ) : null}
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button onClick={() => void save()} disabled={busy} aria-busy={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </div>
  );
}

/** Which forms' responses: all, or only those ticked (Phase 5b). */
function FormsChoice({
  switchId,
  forms,
  allForms,
  setAllForms,
  chosen,
  toggle,
}: {
  switchId: string;
  forms: PickableForm[];
  allForms: boolean;
  setAllForms: (on: boolean) => void;
  chosen: Set<string>;
  toggle: (formId: string, on: boolean) => void;
}) {
  return (
    <div className="grid gap-4 border-t border-divider pt-4">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={switchId} className="grid gap-0.5">
          <span>All forms</span>
          <span className="text-xs font-normal text-muted-foreground">
            Forms and waitlists you add later too.
          </span>
        </Label>
        <Switch id={switchId} checked={allForms} onCheckedChange={(c) => setAllForms(c)} />
      </div>
      {allForms ? null : forms.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No forms yet. With none chosen, no form responses are sent.
        </p>
      ) : (
        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-medium">Only these forms</legend>
          <div className="grid max-h-72 gap-0.5 overflow-y-auto rounded-lg border border-border p-1">
            {forms.map((f) => (
              <Label
                key={f.id}
                className="flex min-h-11 items-center gap-3 rounded-md px-2.5 font-normal hover:bg-muted"
              >
                <Checkbox
                  checked={chosen.has(f.id)}
                  onCheckedChange={(c) => toggle(f.id, c === true)}
                  aria-labelledby={`${switchId}-${f.id}`}
                />
                <span className="grid min-w-0">
                  <span id={`${switchId}-${f.id}`} className="truncate">
                    {f.name}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{f.projectName}</span>
                </span>
              </Label>
            ))}
          </div>
          {chosen.size === 0 ? (
            <p className="text-xs text-muted-foreground">
              With none chosen, no form responses are sent.
            </p>
          ) : null}
        </fieldset>
      )}
    </div>
  );
}

/** "Choose events": what this webhook receives, and for form responses which forms. */
export function EventsPicker(props: {
  id: string;
  forms: PickableForm[];
  events: WebhookEventName[];
  allForms: boolean;
  formIds: string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>Choose events</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>What does this webhook send?</DialogTitle>
          <DialogDescription>Each event you tick is sent to it as it happens.</DialogDescription>
        </DialogHeader>
        {open ? <EventsChoice {...props} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
