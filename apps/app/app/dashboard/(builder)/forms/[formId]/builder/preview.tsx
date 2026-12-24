"use client";

import type { FormDefinition } from "@papertwig/core";
import { replaceEnding } from "@papertwig/core/form-edit";
import { Button } from "@papertwig/ui/components/button";
import { type Editing, FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";
import { themeStyle } from "@papertwig/ui/form-theme";
import { cn } from "@papertwig/ui/lib/utils";
import { MonitorIcon, RotateCcwIcon, SmartphoneIcon } from "lucide-react";
import { useMemo, useState } from "react";
import type { Edit, Selection } from "./builder";
import { pictureUrl, useBuilderFiles } from "./files";
import { questionUpdate } from "./question-settings";

// The live preview (owner's builder mockups): the public page's own renderer with `editing` on, so
// titles and descriptions are edited in place and the selected question or ending is
// shown. Answers typed here go nowhere: submit only shows the ending, and visitors'
// uploads work only on the live page. Pictures come from the form's pages host.
const submit: Submit = async () => ({ ok: true });
const upload: Upload = async () => ({
  ok: false,
  message: "Uploads work once the form is published.",
});

export function Preview({
  draft,
  edit,
  selected,
  onSelect,
  url,
  bare = false,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  url: string;
  /** Tablets and phones: the framed form only, without the width switch and restart. */
  bare?: boolean;
}) {
  const [run, setRun] = useState(0);
  const [width, setWidth] = useState<"desktop" | "mobile">("desktop");
  const files = useBuilderFiles();
  const editing = useMemo<Editing>(
    () => ({
      selected: selected?.id ?? null,
      onSelect: (id) => onSelect({ kind: "question", id }),
      onQuestion: (id, patch) =>
        questionUpdate(
          edit,
          id,
        )({
          ...(patch.label !== undefined ? { label: patch.label } : {}),
          ...(patch.help !== undefined ? { help: patch.help } : {}),
        }),
      onEnding: (id, patch) =>
        edit((d) => {
          const now = d.endings?.find((e) => e.id === id);
          if (!now) return d;
          const next = { ...now, ...patch };
          if (next.body === "") delete next.body;
          return replaceEnding(d, next);
        }),
    }),
    [selected?.id, onSelect, edit],
  );

  const q = draft.questions.findIndex((x) => x.id === selected?.id);
  const endings = draft.endings ?? [];
  const e = endings.findIndex((x) => x.id === selected?.id);
  const where =
    q >= 0
      ? `Question ${q + 1} of ${draft.questions.length}`
      : e >= 0
        ? `Ending ${e + 1} of ${endings.length}`
        : `${draft.questions.length} ${draft.questions.length === 1 ? "question" : "questions"}`;

  const form =
    draft.questions.length === 0 && !endings.some((x) => x.id === selected?.id) ? (
      <div className="grid h-full place-items-center p-6">
        <p className="text-sm text-muted-foreground">Add a question to see it here.</p>
      </div>
    ) : (
      <FormRenderer
        key={run}
        definition={draft}
        onSubmit={submit}
        upload={upload}
        shareUrl={url}
        imageUrl={(imageId) => pictureUrl(files, imageId)}
        editing={editing}
      />
    );
  // The draft's theme on the frame too, so an empty form shows its background.
  const theme = themeStyle(draft);
  const frame =
    "customer-look h-full overflow-y-auto bg-card shadow-[0_0_0_1px_var(--color-border),0_12px_30px_-18px_rgb(40_30_10/0.35)]";

  if (bare)
    return (
      <div style={theme} className={cn(frame, "rounded-[10px] max-md:rounded-[14px]")}>
        {form}
      </div>
    );
  return (
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)]">
      <div className="grid h-12 grid-cols-[1fr_auto_1fr] items-center gap-3 px-4">
        <p className="truncate text-xs text-subtle-foreground">{where}</p>
        <fieldset
          aria-label="Preview width"
          className="m-0 flex gap-0.5 rounded-[9px] border border-border bg-card p-[3px]"
        >
          {(
            [
              ["desktop", "Desktop", MonitorIcon],
              ["mobile", "Mobile", SmartphoneIcon],
            ] as const
          ).map(([w, label, Icon]) => (
            <button
              key={w}
              type="button"
              aria-pressed={width === w}
              onClick={() => setWidth(w)}
              className={cn(
                "inline-flex h-[26px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                width === w && "bg-muted font-semibold text-foreground",
              )}
            >
              <Icon aria-hidden className="size-3.5" /> {label}
            </button>
          ))}
        </fieldset>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Restart preview"
          title="Restart preview. Answers here are not saved."
          className="justify-self-end text-muted-foreground"
          onClick={() => setRun((n) => n + 1)}
        >
          <RotateCcwIcon aria-hidden className="size-4" />
        </Button>
      </div>
      <div className="min-h-0 px-6 pb-6">
        <div
          style={theme}
          className={cn(
            frame,
            "mx-auto rounded-[10px]",
            width === "mobile" ? "max-w-[390px]" : "max-w-none",
          )}
        >
          {form}
        </div>
      </div>
    </div>
  );
}
