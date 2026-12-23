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
import { useActionState, useState } from "react";
import { FormError } from "../../form-error";
import { initialState } from "../../form-state";
import { rowClass } from "../settings/rows";
import { disconnectAppAction, saveConnectionWorkspacesAction } from "./actions";

export type AppView = {
  clientId: string;
  host: string;
  name: string | null;
  connected: string;
  scopes: string[];
  ticked: string[];
  /** Its last changes, newest first (Phase 8b slice 6). */
  actions: { key: string; text: string; workspace: string; when: string }[];
};

export type ChoiceView = { id: string; name: string; allowed: boolean };

// One connected AI app (Phase 8b slice 1): its host, when it connected and what it may do,
// the workspaces it reaches as ticks (saved with one button, used from its next call), and
// Disconnect behind a confirm.
export function ConnectedApp({ app, choices }: { app: AppView; choices: ChoiceView[] }) {
  const [state, action, pending] = useActionState(saveConnectionWorkspacesAction, initialState);
  return (
    <div className={rowClass}>
      <div className="grid min-w-0 gap-0.5">
        <div className="text-sm font-medium break-words">
          {app.host}
          {app.name && app.name !== app.host ? (
            <span className="font-normal text-muted-foreground"> ({app.name})</span>
          ) : null}
        </div>
        <p className="text-[0.8125rem] text-muted-foreground">
          Connected {app.connected}. Can {app.scopes.join(", ")}.
        </p>
      </div>
      <Disconnect app={app} />
      <RecentChanges app={app} />
      <form action={action} className="grid w-full gap-2">
        <input type="hidden" name="clientId" value={app.clientId} />
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="mb-1.5 text-[0.8125rem] text-muted-foreground">
            Workspaces it can reach<span className="sr-only">: {app.host}</span>
          </legend>
          {choices.map((c) => (
            <label
              key={c.id}
              className={`flex items-center gap-2 text-sm ${c.allowed ? "cursor-pointer" : "text-muted-foreground"}`}
            >
              <input
                type="checkbox"
                name="workspace"
                value={c.id}
                defaultChecked={app.ticked.includes(c.id)}
                disabled={!c.allowed}
                className="size-4 accent-primary"
              />
              {c.name}
              {c.allowed ? null : <span className="text-xs">(needs Starter or Pro)</span>}
            </label>
          ))}
        </fieldset>
        <FormError message={state.message} />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p role="status" className="mr-auto text-xs font-medium text-success">
            {state.status === "done" && !pending ? "Saved" : ""}
          </p>
          <Button type="submit" variant="outline" disabled={pending} aria-busy={pending}>
            {pending ? "Saving…" : "Save workspaces"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// What it changed lately: reading isn't listed, only drafts and publishing.
function RecentChanges({ app }: { app: AppView }) {
  return (
    <section className="grid w-full gap-1.5" aria-label={`Recent changes by ${app.host}`}>
      <h3 className="text-[0.8125rem] text-muted-foreground">Recent changes</h3>
      {app.actions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          None yet. Drafts it saves and changes it publishes show here.
        </p>
      ) : (
        <ul className="grid gap-1">
          {app.actions.map((a) => (
            <li key={a.key} className="text-sm break-words">
              {a.text}
              <span className="text-muted-foreground">
                {" "}
                · {a.workspace} · {a.when}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DisconnectForm({ clientId }: { clientId: string }) {
  const [state, action, pending] = useActionState(disconnectAppAction, initialState);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="clientId" value={clientId} />
      <FormError message={state.message} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
          {pending ? "Disconnecting…" : "Disconnect"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Disconnect({ app }: { app: AppView }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="border-destructive/30 text-destructive hover:border-destructive hover:bg-destructive/5"
          />
        }
      >
        Disconnect<span className="sr-only"> {app.host}</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Disconnect {app.host}?</DialogTitle>
          <DialogDescription>
            It stops reaching your workspaces at once. To use it again, connect it again from the
            app; it asks you to sign in here.
          </DialogDescription>
        </DialogHeader>
        {open ? <DisconnectForm clientId={app.clientId} /> : null}
      </DialogContent>
    </Dialog>
  );
}
