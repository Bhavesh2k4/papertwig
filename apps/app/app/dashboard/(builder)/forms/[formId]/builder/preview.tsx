"use client";

import type { FormDefinition } from "@papertwig/core";
import { replaceEnding } from "@papertwig/core/form-edit";
import { Button } from "@papertwig/ui/components/button";
import { type Editing, FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";
import { cn } from "@papertwig/ui/lib/utils";
import { MonitorIcon, RotateCcwIcon, SmartphoneIcon } from "lucide-react";
import { useMemo, useState } from "react";
import type { Edit, Selection } from "./builder";
import { pictureUrl, useBuilderFiles } from "./files";
import { questionUpdate } from "./question-settings";

// The live preview (builder refresh): the public page's own renderer with `editing` on, so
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
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  url: string;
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
          ...(patch.help !== undefined ? { help: patch.help === "" ? undefined : patch.help } : {}),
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

  return (
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)]">
      <div className="flex items-center justify-between gap-2 px-4 py-2">
        <fieldset
          aria-label="Preview width"
          className="m-0 flex gap-0.5 rounded-lg border-0 bg-muted p-0.5"
        >
          {(
            [
              ["desktop", "Desktop", MonitorIcon],
              ["mobile", "Mobile", SmartphoneIcon],
            ] as const
          ).map(([w, label, Icon]) => (
            <Button
              key={w}
              variant={width === w ? "outline" : "ghost"}
              size="xs"
              aria-pressed={width === w}
              onClick={() => setWidth(w)}
              className={cn(width !== w && "border-transparent")}
            >
              <Icon aria-hidden /> {label}
            </Button>
          ))}
        </fieldset>
        <p className="hidden text-xs text-muted-foreground sm:block">Answers here are not saved.</p>
        <Button variant="ghost" size="xs" onClick={() => setRun((n) => n + 1)}>
          <RotateCcwIcon aria-hidden /> Restart
        </Button>
      </div>
      <div className="overflow-y-auto px-4 pb-24 xl:pb-8">
        <div
          data-tool="forms"
          className={cn(
            "mx-auto grid gap-6 rounded-xl border border-border bg-background px-5 py-8 transition-[max-width] sm:px-10",
            width === "mobile" ? "max-w-[390px] sm:px-5" : "max-w-3xl",
          )}
        >
          {draft.questions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add a question to see it here.</p>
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
          )}
        </div>
      </div>
    </div>
  );
}
