"use client";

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
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { Field } from "../../field";
import { FormError } from "../../form-error";
import { type FormState, initialState } from "../../form-state";
import {
  addDomainAction,
  checkDomainAction,
  reconnectDomainAction,
  removeDomainAction,
} from "./domain-actions";

// The custom domain controls on a project's Settings (Phase 6 slice 6). Checks run in the
// jobs Worker a few seconds after a press, so Check now reloads the page's data after a
// short wait to show what it found.

const RELOAD_AFTER_MS = 6000;

export function AddDomainForm({ projectId }: { projectId: string }) {
  const [state, action, pending] = useActionState(addDomainAction, initialState);
  return (
    <form action={action} className="grid gap-3 px-4 py-3">
      <input type="hidden" name="projectId" value={projectId} />
      <FormError message={state.message} />
      <Field
        id="custom-domain"
        name="hostname"
        label="Domain"
        hint="A subdomain you own, such as forms.example.com. You’ll add two DNS records next."
        maxLength={253}
        error={state.fields?.name}
        defaultValue={state.values?.name}
      />
      <div>
        <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
          {pending ? "Adding…" : "Add domain"}
        </Button>
      </div>
    </form>
  );
}

function ActionButton({
  projectId,
  fn,
  label,
  busy,
  reload,
}: {
  projectId: string;
  fn: (prev: FormState, formData: FormData) => Promise<FormState>;
  label: string;
  busy: string;
  reload?: boolean;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(fn, initialState);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!reload || state.status !== "done") return;
    setWaiting(true);
    const t = setTimeout(() => {
      setWaiting(false);
      router.refresh();
    }, RELOAD_AFTER_MS);
    return () => clearTimeout(t);
  }, [state, reload, router]);
  return (
    <form action={action} className="grid justify-items-end gap-1.5">
      <input type="hidden" name="projectId" value={projectId} />
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={pending || waiting}
        aria-busy={pending || waiting}
      >
        {pending || waiting ? busy : label}
      </Button>
      {state.message ? (
        <p role="status" className="text-xs text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function CheckNow({ projectId }: { projectId: string }) {
  return (
    <ActionButton
      projectId={projectId}
      fn={checkDomainAction}
      label="Check now"
      busy="Checking…"
      reload
    />
  );
}

export function Reconnect({ projectId }: { projectId: string }) {
  return (
    <ActionButton
      projectId={projectId}
      fn={reconnectDomainAction}
      label="Reconnect"
      busy="Reconnecting…"
      reload
    />
  );
}

export function RemoveDomain({ projectId, hostname }: { projectId: string; hostname: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(removeDomainAction, initialState);
  useEffect(() => {
    if (state.status === "done") setOpen(false);
  }, [state]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            size="sm"
            variant="outline"
            className="border-destructive/30 text-destructive hover:border-destructive hover:bg-destructive/5"
          />
        }
      >
        Remove<span className="sr-only"> {hostname}</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {hostname}?</DialogTitle>
          <DialogDescription>
            Its pages stop working on this address within a minute or two. They keep working on the
            project’s Papertwig address. You can add a domain again any time.
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="projectId" value={projectId} />
          <FormError message={state.message} />
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
              {pending ? "Removing…" : "Remove domain"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
