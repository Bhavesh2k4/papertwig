"use client";

import type { FormDefinition } from "@papertwig/core";
import { replaceEnding, setWelcome } from "@papertwig/core/form-edit";
import { FORM_LIMITS, WELCOME_ID } from "@papertwig/core/form-rules";
import type { PlanKey } from "@papertwig/core/plans";
import { type Editing, FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";
import { themeStyle } from "@papertwig/ui/form-theme";
import { cn } from "@papertwig/ui/lib/utils";
import { MonitorIcon, SmartphoneIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { AddQuestion } from "./add-question";
import type { Edit, Selection } from "./builder";
import { pictureUrl, useBuilderFiles } from "./files";
import { onHover, pageTools } from "./page-tools";
import { useAddQuestion } from "./question-list";
import { questionUpdate } from "./question-settings";

// The live preview (owner's builder mockups): the public page's own renderer with `editing` on, so
// titles and descriptions are edited in place and the selected question or ending is
// shown, with its logo and picture controls (page-tools.tsx). Answers typed here go nowhere: submit only shows the ending, and
// visitors' files are sent nowhere. Pictures come from the form's pages host.
const submit: Submit = async () => ({ ok: true });
const upload: Upload = async () => ({ ok: true, id: crypto.randomUUID() });

export function Preview({
  draft,
  edit,
  selected,
  onSelect,
  plan,
  url,
  bare = false,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  plan: PlanKey;
  url: string;
  /** Tablets and phones: the framed form only, without the width switch and the + on its edges. */
  bare?: boolean;
}) {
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
      onWelcome: (patch) =>
        edit((d) => {
          if (!d.welcome) return d;
          const next = { ...d.welcome, ...patch };
          return setWelcome(d, { ...next, body: next.body || undefined });
        }),
    }),
    [selected?.id, onSelect, edit],
  );

  const add = useAddQuestion(draft, edit, selected, onSelect);
  const tools = pageTools(draft, edit, selected, plan);

  const q = draft.questions.findIndex((x) => x.id === selected?.id);
  const endings = draft.endings ?? [];
  const e = endings.findIndex((x) => x.id === selected?.id);
  const where =
    q >= 0
      ? `Question ${q + 1} of ${draft.questions.length}`
      : e >= 0
        ? `Ending ${e + 1} of ${endings.length}`
        : selected?.kind === "welcome"
          ? "Welcome page"
          : `${draft.questions.length} ${draft.questions.length === 1 ? "question" : "questions"}`;

  const form =
    draft.questions.length === 0 &&
    selected?.id !== WELCOME_ID &&
    !endings.some((x) => x.id === selected?.id) ? (
      <div className="grid h-full place-items-center p-6">
        <p className="text-sm text-muted-foreground">Add a question to see it here.</p>
      </div>
    ) : (
      <FormRenderer
        definition={draft}
        onSubmit={submit}
        upload={upload}
        shareUrl={url}
        imageUrl={(imageId) => pictureUrl(files, imageId)}
        editing={{ ...editing, tools }}
      />
    );
  // The draft's theme on the frame too, so an empty form shows its background.
  const theme = themeStyle(draft);
  const page = (
    <div
      style={theme}
      className={cn(
        // Confetti covers this page, not the builder around it.
        "customer-look h-full overflow-y-auto border border-border bg-card [contain:layout]",
        !bare && "rounded-sm shadow-float",
      )}
    >
      {form}
    </div>
  );

  if (bare) return <div className="group/page h-full">{page}</div>;
  return (
    <div className="grid h-full grid-rows-[40px_minmax(0,1fr)]">
      <div className="flex items-start justify-between px-0.5">
        <p className="truncate leading-8 text-[0.8125rem] text-muted-foreground">{where}</p>
        <fieldset
          aria-label="Preview width"
          className="m-0 flex rounded-sm border border-border bg-card p-0.5"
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
              aria-label={label}
              title={label}
              onClick={() => setWidth(w)}
              className="grid h-7 w-9 place-items-center rounded-[3px] text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-muted aria-pressed:text-foreground"
            >
              <Icon aria-hidden className="size-4" />
            </button>
          ))}
        </fieldset>
      </div>
      <div className="min-h-0">
        <div
          className={cn(
            "group/page relative mx-auto h-full",
            width === "mobile" && "max-w-[390px]",
          )}
        >
          {page}
          {q >= 0
            ? [q, q + 1].map((at) => (
                <div
                  key={at - q}
                  className={cn(
                    onHover,
                    "absolute left-1/2 z-20 -translate-x-1/2",
                    at === q ? "-top-3.5" : "bottom-1.5",
                  )}
                >
                  <AddQuestion
                    variant="icon"
                    label={at === q ? "Add question before" : "Add question after"}
                    anonymous={draft.settings?.anonymous ?? false}
                    disabled={draft.questions.length >= FORM_LIMITS.questions}
                    onAdd={(type) => add(type, at)}
                  />
                </div>
              ))
            : null}
        </div>
      </div>
    </div>
  );
}
