"use client";

import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { ImageIcon, LoaderIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { pictureUrl, uploadPicture, useBuilderFiles } from "./files";

const MB = 1024 * 1024;

/**
 * An option's picture: a thumbnail that is also the button to upload or change it. The app
 * checks the file's bytes, size and the workspace's storage; the browser checks only the
 * size, to save a wasted upload. Messages are announced.
 */
export function PictureSlot({
  label,
  imageId,
  onUploaded,
}: {
  label: string;
  imageId: string | undefined;
  onUploaded: (imageId: string) => void;
}) {
  const files = useBuilderFiles();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const messageId = useId();

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > L.pictureBytes) {
      setMessage(`Pictures can be up to ${Math.round(L.pictureBytes / MB)} MB.`);
      return;
    }
    setBusy(true);
    setMessage("");
    const result = await uploadPicture(files, file);
    setBusy(false);
    if (result.ok) onUploaded(result.id);
    else setMessage(result.message);
  };

  return (
    <div className="relative shrink-0">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-10 overflow-hidden rounded-lg p-0"
        aria-label={`${imageId ? "Change" : "Upload"} picture for ${label.toLowerCase()}`}
        aria-describedby={message ? messageId : undefined}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? (
          <LoaderIcon aria-hidden className="animate-spin" />
        ) : imageId ? (
          <img src={pictureUrl(files, imageId)} alt="" className="size-full object-cover" />
        ) : (
          <ImageIcon aria-hidden />
        )}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <p
        id={messageId}
        role="status"
        className={
          message && !busy
            ? "absolute top-full left-0 z-10 mt-1 w-56 rounded-md bg-popover p-2 text-xs text-destructive shadow"
            : "sr-only"
        }
      >
        {busy ? "Uploading picture" : message}
      </p>
    </div>
  );
}
