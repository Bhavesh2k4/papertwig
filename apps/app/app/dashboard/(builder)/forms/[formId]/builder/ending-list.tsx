"use client";

import type { FormDefinition } from "@papertwig/core";
import { addEnding, deleteItem, moveEnding } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { CheckIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import type { Edit, Selection } from "./builder";
import { endingGoes } from "./delete-words";
import { ConfirmDelete, RowMenu } from "./row-menu";

type Ending = NonNullable<FormDefinition["endings"]>[number];

// Endings under the questions (owner's builder mockups). The first is the default, shown
// when no rule picks another; "Make default" moves an ending to the top.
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
    <div className="px-2 pb-3">
      <div className="mt-3.5 flex h-10 items-center border-t border-border pr-0.5 pl-2">
        <h2 className="text-[0.8125rem] font-semibold">Endings</h2>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Add ending"
          className="ml-auto"
          disabled={endings.length >= L.endings}
          onClick={add}
        >
          <PlusIcon aria-hidden className="size-3.5" />
        </Button>
      </div>
      {endings.length === 0 ? (
        <p className="px-2 py-2 text-[0.8125rem] text-subtle-foreground">
          None yet: visitors see a plain thank-you.
        </p>
      ) : (
        <ol className="flex flex-col gap-px" aria-label="Endings">
          {endings.map((e, i) => {
            const here = selected?.kind === "ending" && selected.id === e.id;
            return (
              <li
                key={e.id}
                data-selected={here || undefined}
                className="group flex h-10 items-center gap-2.5 rounded-lg pr-2 pl-2.5 text-[0.8125rem] text-foreground/85 hover:bg-muted data-selected:bg-card data-selected:font-semibold data-selected:text-foreground data-selected:ring-1 data-selected:ring-border"
              >
                <span aria-hidden className="w-4 shrink-0" />
                <button
                  type="button"
                  onClick={() => onSelect({ kind: "ending", id: e.id })}
                  aria-current={here ? "true" : undefined}
                  aria-label={`Ending ${i + 1}${i === 0 ? ", default" : ""}: ${e.title}`}
                  className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="grid size-[22px] shrink-0 place-items-center rounded-md bg-qtype-other text-foreground/85">
                    <CheckIcon aria-hidden className="size-[13px]" strokeWidth={2} />
                  </span>
                  <span className="truncate">{e.title || "Untitled"}</span>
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
      <ConfirmDelete
        open={deleting !== null}
        title="Delete this ending?"
        description={deleting ? endingGoes(draft, deleting) : ""}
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
