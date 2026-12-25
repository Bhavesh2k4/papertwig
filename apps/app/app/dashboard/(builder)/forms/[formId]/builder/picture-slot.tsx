"use client";

import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { ImageIcon, LoaderIcon } from "lucide-react";
import type * as React from "react";
import { useId, useRef, useState } from "react";
import { pictureUrl, uploadPicture, useBuilderFiles } from "./files";

const MB = 1024 * 1024;

/**
 * Picks and uploads a picture. The app checks the file's bytes, size and the workspace's
 * storage; the browser checks only the size, to save a wasted upload.
 */
export function usePicture(onUploaded: (imageId: string) => void) {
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
  return { files, input, busy, message, messageId, fileInput, pick };
}

/** An option's picture: a thumbnail that is also the button to upload or change it. */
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
          <img
            crossOrigin="anonymous"
            src={pictureUrl(files, imageId)}
            alt=""
            className="size-full object-cover"
          />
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
 * A settings row's picture (link preview's share image and favicon): the label on the
 * left, Upload on the right, or the picture with Change and Remove once there.
 */
export function UploadRow({
  label,
  imageId,
  onChange,
  disabled,
  tag,
  thumbnail = true,
}: {
  label: React.ReactNode;
  imageId: string | undefined;
  onChange: (imageId: string | undefined) => void;
  disabled?: boolean;
  tag?: React.ReactNode;
  /** Off where the picture already shows beside the row. */
  thumbnail?: boolean;
}) {
  const { files, input, busy, message, messageId, fileInput } = usePicture(onChange);
  const labelId = useId();
  return (
    <div className="grid gap-1">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <span id={labelId} className="inline-flex items-center gap-1.5 text-sm">
          {label}
          {tag}
        </span>
        <span className="flex items-center gap-2">
          {thumbnail && imageId ? (
            <img
              crossOrigin="anonymous"
              src={pictureUrl(files, imageId)}
              alt=""
              className="size-8 rounded-md border border-border object-cover"
            />
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-[30px]"
            disabled={busy || disabled}
            aria-describedby={`${labelId}${message ? ` ${messageId}` : ""}`}
            onClick={() => input.current?.click()}
          >
            {busy ? "Uploading…" : imageId ? "Change" : "Upload"}
          </Button>
          {imageId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[30px]"
              aria-describedby={labelId}
              onClick={() => onChange(undefined)}
            >
              Remove
            </Button>
          ) : null}
        </span>
      </div>
      {fileInput}
      <p
        id={messageId}
        role="status"
        className={message && !busy ? "text-xs text-destructive" : "sr-only"}
      >
        {busy ? "Uploading picture" : message}
      </p>
    </div>
  );
}
