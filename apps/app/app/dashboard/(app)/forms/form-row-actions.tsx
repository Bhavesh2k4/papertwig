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
} from "@papertwig/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { EllipsisIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { copyText } from "../../copy-button";
import { FormError } from "../../form-error";
import { initialState } from "../../form-state";
import { deleteFormAction } from "./actions";

function DeleteForm({ id, setOpen }: { id: string; setOpen: (open: boolean) => void }) {
  const [state, action, pending] = useActionState(deleteFormAction, initialState);
  useEffect(() => {
    if (state.status === "done") setOpen(false);
  }, [state, setOpen]);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <FormError message={state.message} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
          {pending ? "Deleting…" : "Delete form"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// The ⋯ menu of one form row. Copy link is here on phones, where the Link column hides.
// Delete is the owner's (`canDelete`); the action checks again.
export function FormRowActions({
  id,
  name,
  url,
  canDelete,
}: {
  id: string;
  name: string;
  url: string | null;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`More actions for ${name}`} />}
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem onClick={() => router.push(`/dashboard/forms/${id}`)}>
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => router.push(`/dashboard/forms/${id}/responses`)}>
            Responses
          </DropdownMenuItem>
          {url ? (
            <DropdownMenuItem className="md:hidden" onClick={() => copyText(url)}>
              Copy link
            </DropdownMenuItem>
          ) : null}
          {canDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
                Delete
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {name}?</DialogTitle>
            <DialogDescription>
              This deletes the form and its draft. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {deleting ? <DeleteForm id={id} setOpen={setDeleting} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
