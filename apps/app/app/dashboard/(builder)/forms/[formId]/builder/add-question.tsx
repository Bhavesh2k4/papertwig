"use client";

import { type BuilderType, TYPE_NAMES } from "@papertwig/core/form-edit";
import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@papertwig/ui/components/dialog";
import { Input } from "@papertwig/ui/components/input";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon, SearchIcon } from "lucide-react";
import { type KeyboardEvent, useId, useMemo, useState } from "react";
import { TYPE_GROUPS, TYPE_ICONS } from "./type-icons";

// The add-question palette (builder refresh): all 20 types in four groups, filtered as you
// type. The search box keeps focus; the arrow keys move through the matches
// (aria-activedescendant) and Enter adds the one marked.

export function AddQuestion({
  onAdd,
  disabled,
  compact,
}: {
  onAdd: (type: BuilderType) => void;
  disabled?: boolean;
  /** An icon button, for the narrow screens' question bar. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TYPE_GROUPS.map((g) => ({
      ...g,
      types: g.types.filter((t) => !q || TYPE_NAMES[t].toLowerCase().includes(q)),
    })).filter((g) => g.types.length > 0);
  }, [query]);
  const flat = groups.flatMap((g) => g.types);
  const at = Math.min(active, Math.max(flat.length - 1, 0));
  const optionId = (t: BuilderType) => `${listId}-${t}`;

  const choose = (type: BuilderType) => {
    onAdd(type);
    setOpen(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((at + step + flat.length) % Math.max(flat.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const t = flat[at];
      if (t) choose(t);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setQuery("");
          setActive(0);
        }
      }}
    >
      <DialogTrigger
        render={
          compact ? (
            <Button size="icon-sm" aria-label="Add question" disabled={disabled} />
          ) : (
            <Button size="sm" variant="outline" className="w-full" disabled={disabled} />
          )
        }
      >
        <PlusIcon aria-hidden />
        {compact ? null : "Add question"}
      </DialogTrigger>
      <DialogContent className="gap-3 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a question</DialogTitle>
          <DialogDescription className="sr-only">
            Type to filter, use the arrow keys to move and Enter to add.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            role="combobox"
            aria-label="Search question types"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={flat[at] ? optionId(flat[at]) : undefined}
            value={query}
            placeholder="Search types"
            className="pl-9"
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <div
          id={listId}
          role="listbox"
          aria-label="Question types"
          className="grid max-h-[60vh] gap-3 overflow-y-auto"
        >
          {groups.length === 0 ? (
            <p className="p-2 text-sm text-muted-foreground">No type matches “{query}”.</p>
          ) : (
            groups.map((g) => (
              <fieldset
                key={g.title}
                aria-label={g.title}
                className="m-0 grid min-w-0 gap-1 border-0 p-0"
              >
                <p aria-hidden className="px-2 text-xs font-semibold text-muted-foreground">
                  {g.title}
                </p>
                <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">
                  {g.types.map((t) => {
                    const Icon = TYPE_ICONS[t];
                    const marked = flat[at] === t;
                    return (
                      // biome-ignore lint/a11y/useKeyWithClickEvents: the search box handles keys (aria-activedescendant)
                      <div
                        key={t}
                        id={optionId(t)}
                        role="option"
                        tabIndex={-1}
                        aria-selected={marked}
                        onClick={() => choose(t)}
                        onPointerMove={() => setActive(flat.indexOf(t))}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm",
                          marked && "bg-muted",
                        )}
                      >
                        <span className="grid size-7 place-items-center rounded-md bg-tool-soft text-tool-ink">
                          <Icon aria-hidden className="size-4" />
                        </span>
                        {TYPE_NAMES[t]}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
