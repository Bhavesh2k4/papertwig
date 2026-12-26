"use client";

import { BOARD_PAGE_ERRORS } from "@papertwig/core/board-page";
import { AVATAR_MAX_BYTES, AVATAR_TYPES } from "@papertwig/core/testimonial";
import type { CollectLogoResponse } from "@papertwig/core/testimonial-collect";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

// The Page tab's small parts: a labelled field, a picture's upload, "+ Something" and "×".

const FAILED = "That did not work. Check your connection and try again.";
const PLUS =
  "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-sm text-[0.8125rem] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 pointer-coarse:min-h-11";

/** One line of words, with what is wrong with it under it. */
export function Field({
  label,
  hideLabel,
  value,
  max,
  placeholder,
  problem,
  onChange,
}: {
  label: string;
  /** For a pair in one row, whose placeholders show what goes where. */
  hideLabel?: boolean;
  value: string;
  max: number;
  placeholder?: string;
  problem: string | undefined;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <Label htmlFor={id} className={cn("text-[0.8125rem]", hideLabel && "sr-only")}>
        {label}
      </Label>
      <Input
        id={id}
        value={value}
        maxLength={max}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {problem ? (
        <p id={`${id}-problem`} className="text-[0.8125rem] font-medium text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

export function PlusButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn(PLUS, "justify-self-start")}>
      <PlusIcon aria-hidden className="size-3.5" />
      {children}
    </button>
  );
}

export function RemoveButton({
  what,
  className,
  onClick,
}: {
  what: string;
  /** To sit level with what it is beside. */
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Remove ${what}`}
      title="Remove"
      onClick={onClick}
      className={cn(
        "grid size-8 shrink-0 cursor-pointer place-content-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11",
        className,
      )}
    >
      <XIcon aria-hidden className="size-4" />
    </button>
  );
}

/** Picks a picture and keeps it for the page; visitors see it once the page is saved. */
export function PictureUpload({
  projectId,
  what,
  words,
  onDone,
}: {
  projectId: string;
  /** Such as "logo". */
  what: string;
  /** "Replace" is a small button; "Logo" or "Picture" a "+" one. */
  words: string;
  onDone: (imageId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const upload = async (file: File) => {
    if (file.size > AVATAR_MAX_BYTES) return setProblem(BOARD_PAGE_ERRORS.logoSize);
    setBusy(true);
    setProblem(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch(`/api/projects/${projectId}/feedback/image`, {
        method: "POST",
        body,
      });
      const answer = (await res.json()) as CollectLogoResponse;
      if (answer.ok) onDone(answer.id);
      else setProblem(answer.message);
    } catch {
      setProblem(FAILED);
    }
    setBusy(false);
  };
  const replace = words === "Replace";
  return (
    <div className="grid justify-items-start gap-1">
      <label
        className={cn(
          "has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:opacity-60",
          replace
            ? "inline-flex h-8 cursor-pointer items-center rounded-sm border border-input bg-card px-3 text-[0.8125rem] font-medium hover:bg-accent pointer-coarse:h-11"
            : PLUS,
        )}
      >
        {replace ? null : <PlusIcon aria-hidden className="size-3.5" />}
        {busy ? "Uploading…" : words}
        {replace ? <span className="sr-only"> {what}</span> : null}
        <input
          type="file"
          accept={AVATAR_TYPES.join(",")}
          disabled={busy}
          className="sr-only"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) void upload(file);
          }}
        />
      </label>
      {problem ? (
        <p role="alert" className="text-[0.8125rem] font-medium text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
