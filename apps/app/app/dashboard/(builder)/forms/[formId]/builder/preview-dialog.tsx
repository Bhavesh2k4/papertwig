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
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <EyeIcon aria-hidden /> <span className="max-sm:sr-only">Preview</span>
      </DialogTrigger>
      <DialogContent data-tool="forms" className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-display text-h3 font-extrabold">{name}</DialogTitle>
          <DialogDescription>A preview of the draft. Answers here are not saved.</DialogDescription>
        </DialogHeader>
        {open ? (
          <FormRenderer
            definition={draft}
            onSubmit={submit}
            upload={upload}
            shareUrl={url}
            imageUrl={(imageId) => pictureUrl(files, imageId)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
