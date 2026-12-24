"use client";

import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { ImageIcon, LoaderIcon, UploadIcon } from "lucide-react";
import type * as React from "react";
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
  return { files, input, busy, message, messageId, fileInput, pick };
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
 * An ending's cover (owner's builder mockups): a dashed box to click or drop a picture on;
 * once there, the picture with Change and Remove.
 */
export function CoverDrop({
  label,
  imageId,
  onChange,
}: {
  label: string;
  imageId: string | undefined;
  onChange: (imageId: string | undefined) => void;
}) {
  const { files, input, busy, message, messageId, fileInput, pick } = usePicture(onChange);
  const [over, setOver] = useState(false);
  return (
    <div className="grid gap-2">
      {imageId ? (
        <div className="flex items-center gap-3">
          <img
            src={pictureUrl(files, imageId)}
            alt=""
            className="h-16 w-[100px] rounded-lg border border-border object-cover"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            aria-label={`Change ${label.toLowerCase()}`}
            onClick={() => input.current?.click()}
          >
            Change
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Remove ${label.toLowerCase()}`}
            onClick={() => onChange(undefined)}
          >
            Remove
          </Button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          aria-describedby={message ? messageId : undefined}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void pick(e.dataTransfer.files[0]);
          }}
          className={`flex h-16 items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-dashed bg-card text-[0.8125rem] font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring ${over ? "border-foreground" : "border-input/50"}`}
        >
          {busy ? (
            <LoaderIcon aria-hidden className="size-4 animate-spin" />
          ) : (
            <UploadIcon aria-hidden className="size-4" />
          )}
          {busy ? "Uploading…" : "Upload image"}
        </button>
      )}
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
