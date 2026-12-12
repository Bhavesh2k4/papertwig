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
function usePicture(onUploaded: (imageId: string) => void) {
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
  const fileInput = (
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
  );
  return { files, input, busy, message, messageId, fileInput };
}

export function PictureSlot({
  label,
  imageId,
  onUploaded,
}: {
  label: string;
  imageId: string | undefined;
  onUploaded: (imageId: string) => void;
}) {
  const { files, input, busy, message, messageId, fileInput } = usePicture(onUploaded);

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
      {fileInput}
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

/**
 * A larger picture with a label: an ending's cover, a link preview's share image or
 * favicon. Upload, change or remove; uploads are checked like option pictures.
 */
export function CoverSlot({
  label,
  imageId,
  onChange,
  disabled,
  hint,
  square,
}: {
  label: string;
  imageId: string | undefined;
  onChange: (imageId: string | undefined) => void;
  disabled?: boolean;
  hint?: string;
  square?: boolean;
}) {
  const { files, input, busy, message, messageId, fileInput } = usePicture(onChange);
  const labelId = useId();
  return (
    <div className="grid gap-2">
      <p id={labelId} className="text-sm font-medium">
        {label}
      </p>
      <div className="flex items-center gap-3">
        <div
          className={`grid shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted text-muted-foreground ${square ? "size-12" : "aspect-[1.91/1] w-28"}`}
        >
          {busy ? (
            <LoaderIcon aria-hidden className="size-4 animate-spin" />
          ) : imageId ? (
            <img src={pictureUrl(files, imageId)} alt="" className="size-full object-cover" />
          ) : (
            <ImageIcon aria-hidden className="size-4" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || disabled}
            aria-describedby={`${labelId}${message ? ` ${messageId}` : ""}`}
            onClick={() => input.current?.click()}
          >
            {imageId ? "Change" : "Upload"}
          </Button>
          {imageId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-describedby={labelId}
              onClick={() => onChange(undefined)}
            >
              Remove
            </Button>
          ) : null}
        </div>
        {fileInput}
      </div>
      <p
        id={messageId}
        role="status"
        className={message && !busy ? "text-xs text-destructive" : "sr-only"}
      >
        {busy ? "Uploading picture" : message}
      </p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
