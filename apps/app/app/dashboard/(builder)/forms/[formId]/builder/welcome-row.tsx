"use client";

import type { FormDefinition } from "@papertwig/core";
import { setWelcome } from "@papertwig/core/form-edit";
import { WELCOME_ID } from "@papertwig/core/form-rules";
import { cn } from "@papertwig/ui/lib/utils";
import { HandIcon, PlusIcon } from "lucide-react";
import type { Edit, Selection } from "./builder";
import { RowMenu } from "./row-menu";

const row =
  "group flex h-10 items-center gap-2.5 rounded-lg pr-2 pl-2.5 text-[0.8125rem] text-foreground/85 hover:bg-muted data-selected:bg-muted data-selected:font-semibold data-selected:text-foreground data-selected:ring-1 data-selected:ring-border";
const button =
  "flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring";
const tile = "grid size-[22px] shrink-0 place-items-center rounded-md";

/** Above the questions: the page people see first, or a row that adds one. */
export function WelcomeRow({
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
  const open = () => onSelect({ kind: "welcome", id: WELCOME_ID });
  const { welcome } = draft;
  if (!welcome)
    return (
      <div className={row}>
        <span aria-hidden className="w-4 shrink-0" />
        <button
          type="button"
          className={cn(button, "text-muted-foreground hover:text-foreground")}
          onClick={() => {
            edit((d) => setWelcome(d, { title: "Welcome" }));
            open();
          }}
        >
          <span className={cn(tile, "border border-dashed border-input")}>
            <PlusIcon aria-hidden className="size-3" />
          </span>
          Add welcome page
        </button>
      </div>
    );
  const here = selected?.kind === "welcome";
  return (
    <div data-selected={here || undefined} className={row}>
      <span aria-hidden className="w-4 shrink-0" />
      <button
        type="button"
        onClick={open}
        aria-current={here ? "true" : undefined}
        aria-label={`Welcome page: ${welcome.title}`}
        className={button}
      >
        <span className={cn(tile, "bg-qtype-other text-foreground/85")}>
          <HandIcon aria-hidden className="size-[13px]" strokeWidth={2} />
        </span>
        <span className="truncate">{welcome.title || "Untitled"}</span>
      </button>
      <RowMenu
        label="Welcome page actions"
        items={[
          {
            label: "Delete",
            onClick: () => {
              edit((d) => setWelcome(d, undefined));
              if (here) onSelect(null);
            },
            destructive: true,
          },
        ]}
      />
    </div>
  );
}
