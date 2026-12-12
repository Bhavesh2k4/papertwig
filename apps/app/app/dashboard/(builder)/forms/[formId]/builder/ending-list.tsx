"use client";

import type { FormDefinition } from "@papertwig/core";
import { addEnding, deleteItem, moveEnding } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { FlagIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import type { Edit, Selection } from "./builder";
import { ConfirmDelete, RowMenu } from "./row-menu";

type Ending = NonNullable<FormDefinition["endings"]>[number];

// Endings under the questions (builder refresh). The first is the default, shown when no
// rule picks another; "Make default" moves an ending to the top.
export function EndingList({
  draft,
  edit,
  selected,
  onSelect,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
}) {
  const endings = draft.endings ?? [];
  const [deleting, setDeleting] = useState<Ending | null>(null);
  const add = () => {
    let id = "";
    edit((d) => {
      const next = addEnding(d);
      id = next.endings?.at(-1)?.id ?? "";
      return next;
    });
    if (id) onSelect({ kind: "ending", id });
  };

  return (
    <div className="grid gap-2">
      <h2 className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Endings
      </h2>
      {endings.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">
          None yet: visitors see a plain thank-you.
        </p>
      ) : (
        <ol className="grid gap-0.5" aria-label="Endings">
          {endings.map((e, i) => {
            const here = selected?.kind === "ending" && selected.id === e.id;
            return (
              <li
                key={e.id}
                data-selected={here || undefined}
                className="group flex items-center gap-0.5 rounded-lg pr-1 pl-6 hover:bg-muted data-selected:bg-tool-soft"
              >
                <button
                  type="button"
                  onClick={() => onSelect({ kind: "ending", id: e.id })}
                  aria-current={here ? "true" : undefined}
                  aria-label={`Ending ${i + 1}${i === 0 ? ", default" : ""}: ${e.title}`}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-2 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                    <FlagIcon aria-hidden className="size-3.5" />
                  </span>
                  <span className="truncate font-medium">{e.title || "Untitled"}</span>
                  {i === 0 ? (
                    <span className="shrink-0 text-xs text-muted-foreground">Default</span>
                  ) : null}
                </button>
                <RowMenu
                  label={`Ending ${i + 1} actions`}
                  items={[
                    {
                      label: "Make default",
                      onClick: i === 0 ? undefined : () => edit((d) => moveEnding(d, i, 0)),
                    },
                    { label: "Delete", onClick: () => setDeleting(e), destructive: true },
                  ]}
                />
              </li>
            );
          })}
        </ol>
      )}
      <Button
        size="sm"
        variant="outline"
        className="w-full"
        disabled={endings.length >= L.endings}
        onClick={add}
      >
        <PlusIcon aria-hidden /> Add ending
      </Button>
      <ConfirmDelete
        open={deleting !== null}
        title="Delete this ending?"
        description={`“${deleting?.title ?? ""}” goes, with any rule that leads to it.`}
        action="Delete ending"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) {
            const gone = deleting.id;
            edit((d) => deleteItem(d, { kind: "ending", id: gone }));
            if (selected?.id === gone) onSelect(null);
          }
          setDeleting(null);
        }}
      />
    </div>
  );
}
