"use client";

import { CATEGORY_NAME_MAX } from "@papertwig/core/feedback";
import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@papertwig/ui/components/dialog";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { addCategoryAction, removeCategoryAction, renameCategoryAction } from "./actions";
import { PROBLEM, useSave } from "./use-save";

type Tag = { id: string; name: string; ideas: number };

const CHIP =
  "flex h-9 max-w-full items-center rounded-sm border border-border focus-within:border-foreground pointer-coarse:h-11";
const SMALL =
  "shrink-0 cursor-pointer rounded-sm outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 pointer-coarse:h-9";
const WORDS =
  "field-sizing-content min-w-0 max-w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground";

/** The board's tags: press a name to change it, the cross to remove it, or type a new one. */
export function TagList({ projectId, tags }: { projectId: string; tags: Tag[] }) {
  const { save, pending, error } = useSave();
  const [removing, setRemoving] = useState<Tag | null>(null);
  const remove = (tag: Tag) => save(removeCategoryAction, { projectId, categoryId: tag.id });

  return (
    <div className="grid gap-2">
      <ul aria-label="Tags" className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <li key={tag.id} className={cn(CHIP, "gap-1 pr-1 pl-3")}>
            <TagName
              // A saved name starts it again.
              key={tag.name}
              name={tag.name}
              onSave={(name, undo) =>
                save(
                  renameCategoryAction,
                  { projectId, categoryId: tag.id, name },
                  (ok) => ok || undo(),
                )
              }
            />
            <button
              type="button"
              aria-label={`Remove ${tag.name}`}
              disabled={pending}
              onClick={() => (tag.ideas > 0 ? setRemoving(tag) : remove(tag))}
              className={cn(
                SMALL,
                "grid size-7 place-items-center text-muted-foreground pointer-coarse:w-9",
              )}
            >
              <XIcon aria-hidden className="size-3.5" />
            </button>
          </li>
        ))}
        <li className={cn(CHIP, "border-dashed border-input pr-1 pl-3")}>
          <NewTag
            pending={pending}
            onAdd={(name, clear) =>
              save(addCategoryAction, { projectId, name }, (ok) => ok && clear())
            }
          />
        </li>
      </ul>
      {error ? (
        <p role="alert" className={PROBLEM}>
          {error}
        </p>
      ) : null}
      <Dialog open={removing !== null} onOpenChange={(open) => open || setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {removing?.name}?</DialogTitle>
            <DialogDescription>
              {removing?.ideas === 1 ? "1 idea loses" : `${removing?.ideas ?? 0} ideas lose`} this
              tag. The {removing?.ideas === 1 ? "idea stays" : "ideas stay"}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                if (removing) remove(removing);
                setRemoving(null);
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Saved on Enter or on leaving it; Escape, or an empty name, puts the old one back. */
function TagName({
  name,
  onSave,
}: {
  name: string;
  onSave: (name: string, undo: () => void) => void;
}) {
  const [typed, setTyped] = useState(name);
  return (
    <input
      aria-label={`Name of tag ${name}`}
      maxLength={CATEGORY_NAME_MAX}
      autoComplete="off"
      value={typed}
      onChange={(e) => setTyped(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setTyped(name);
      }}
      onBlur={() => {
        const next = typed.trim();
        if (next === "" || next === name) setTyped(name);
        else onSave(next, () => setTyped(name));
      }}
      className={WORDS}
    />
  );
}

function NewTag({
  pending,
  onAdd,
}: {
  pending: boolean;
  onAdd: (name: string, clear: () => void) => void;
}) {
  const [name, setName] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() && !pending) onAdd(name.trim(), () => setName(""));
      }}
      className="flex min-w-0 items-center gap-1.5"
    >
      <PlusIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        aria-label="New tag"
        placeholder="Add a tag"
        maxLength={CATEGORY_NAME_MAX}
        autoComplete="off"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className={cn(WORDS, "min-w-20 pr-2")}
      />
      {name.trim() ? (
        <button
          type="submit"
          disabled={pending}
          className={cn(SMALL, "h-7 px-2 text-[0.8125rem] font-medium")}
        >
          Add<span className="sr-only"> tag</span>
        </button>
      ) : null}
    </form>
  );
}
