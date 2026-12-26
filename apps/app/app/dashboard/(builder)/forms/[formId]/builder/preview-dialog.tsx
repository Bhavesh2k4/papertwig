"use client";

import type { FormDefinition } from "@papertwig/core";
import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@papertwig/ui/components/dialog";
import { type EmailCodes, FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";
import { EyeIcon } from "lucide-react";
import { useState } from "react";
import { pictureUrl, useBuilderFiles } from "./files";

const submit: Submit = async () => ({ ok: true });
const codes: EmailCodes = {
  send: async () => ({ ok: true, id: "preview" }),
  check: async () => ({ ok: true }),
  google: async () => ({
    ok: false,
    message: "Google opens on the live form, not in the preview.",
  }),
  note: "In the preview nothing is sent, and any 6 digits work.",
};
// Taken but sent nowhere, so files and signatures can be tried too.
const upload: Upload = async () => ({ ok: true, id: crypto.randomUUID() });

/**
 * The draft as a visitor sees it, nothing editable, from any tab. Answers are not saved. It fills
 * the window but for one thin bar, so the form is about the size it has on its own page.
 */
export function PreviewDialog({
  draft,
  name,
  url,
}: {
  draft: FormDefinition;
  name: string;
  url: string;
}) {
  const [open, setOpen] = useState(false);
  const files = useBuilderFiles();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="h-[34px] bg-card text-[0.8125rem] max-xl:w-[34px] max-xl:px-0 max-md:hidden"
          />
        }
      >
        <EyeIcon aria-hidden /> <span className="max-xl:sr-only">Preview</span>
      </DialogTrigger>
      <DialogContent className="top-0 left-0 flex h-dvh max-w-none translate-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:max-w-none">
        <DialogHeader className="h-11 flex-row items-center gap-3 border-b border-border pr-12 pl-4">
          <DialogTitle className="truncate pr-0 text-sm font-semibold">{name}</DialogTitle>
          <DialogDescription className="shrink-0 text-xs">
            Preview. Answers are not saved.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {open ? (
            <FormRenderer
              definition={draft}
              onSubmit={submit}
              upload={upload}
              codes={codes}
              shareUrl={url}
              imageUrl={(imageId) => pictureUrl(files, imageId)}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
