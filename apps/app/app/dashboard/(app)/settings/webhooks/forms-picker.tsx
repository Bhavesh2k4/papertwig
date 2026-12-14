"use client";

import { WEBHOOK_ERRORS } from "@papertwig/core/webhook-rules";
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

// Mounted only while the dialog is open, so each opening starts from what is saved.
function FormsChoice({
  id,
  forms,
  allForms: savedAll,
  formIds: savedIds,
  onDone,
}: {
  id: string;
  forms: PickableForm[];
  allForms: boolean;
  formIds: string[];
  onDone: () => void;
}) {
  const [allForms, setAllForms] = useState(savedAll);
  const [chosen, setChosen] = useState(() => new Set(savedIds));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const switchId = useId();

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
    const result = await setWebhookFormsAction({ id, allForms, formIds }).catch(() => null);
    setBusy(false);
    if (!result) return setError(WEBHOOK_ERRORS.saveFailed);
    if (!result.ok) return setError(result.message);
    onDone();
  };

  return (
    <div className="grid gap-4">
      <FormError message={error} />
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
          No forms yet. With none chosen, this webhook sends nothing.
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
              With none chosen, this webhook sends nothing.
            </p>
          ) : null}
        </fieldset>
      )}
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button onClick={() => void save()} disabled={busy} aria-busy={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </div>
  );
}

/** "Choose forms": all of the workspace's forms, or only those ticked. */
export function FormsPicker(props: {
  id: string;
  forms: PickableForm[];
  allForms: boolean;
  formIds: string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>Choose forms</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Which forms does this webhook send?</DialogTitle>
          <DialogDescription>Each new response to these is sent to it.</DialogDescription>
        </DialogHeader>
        {open ? <FormsChoice {...props} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
