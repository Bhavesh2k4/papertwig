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
import { FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";
import { EyeIcon } from "lucide-react";
import { useState } from "react";
import { pictureUrl, useBuilderFiles } from "./files";

const submit: Submit = async () => ({ ok: true });
const upload: Upload = async () => ({
  ok: false,
  message: "Uploads work once the form is published.",
});

/** The draft as a visitor sees it, nothing editable, from any tab. Answers are not saved. */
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
      <DialogContent className="flex h-[min(88dvh,820px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="border-b border-border px-5 py-3 pr-12">
          <DialogTitle className="text-sm font-semibold">{name}</DialogTitle>
          <DialogDescription className="text-xs">
            A preview of the draft. Answers here are not saved.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {open ? (
            <FormRenderer
              definition={draft}
              onSubmit={submit}
              upload={upload}
              shareUrl={url}
              imageUrl={(imageId) => pictureUrl(files, imageId)}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
