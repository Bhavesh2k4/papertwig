"use client";

import { type BuilderType, TYPE_NAMES } from "@papertwig/core/form-edit";
import { identifies } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@papertwig/ui/components/dialog";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useId, useMemo, useState } from "react";
import { POPULAR, TYPE_GROUPS, TYPE_HINTS, TYPE_ICONS, typeTile } from "./type-icons";

// The add-question palette (owner's builder mockups): a search box over four columns,
// Popular, then Contact with Text & numbers, Choice, and Rating with Other. The search box
// keeps focus; the arrow keys move through the types (aria-activedescendant), Enter adds
// the one marked, and the footer says what it is. Typing shows the matches in one list.

type Column = { title: string; types: BuilderType[] }[];

const GROUP = Object.fromEntries(TYPE_GROUPS.map((g) => [g.title, g.types]));
const COLUMNS: Column[] = [
  [{ title: "Popular", types: POPULAR }],
  [
    { title: "Contact", types: GROUP.Contact ?? [] },
    { title: "Text & numbers", types: GROUP["Text & numbers"] ?? [] },
  ],
  [{ title: "Choice", types: GROUP.Choice ?? [] }],
  [
    { title: "Rating", types: GROUP.Rating ?? [] },
    { title: "Other", types: GROUP.Other ?? [] },
  ],
];
const COUNT = TYPE_GROUPS.reduce((n, g) => n + g.types.length, 0);

export function AddQuestion({
  onAdd,
  disabled,
  anonymous,
  variant,
  label = "Add question",
}: {
  onAdd: (type: BuilderType) => void;
  disabled?: boolean;
  /** An anonymous form: the types that ask who someone is are shown, but cannot be added. */
  anonymous: boolean;
  /**
   * "header": the small "Add" in the question list's header. "bar": "Add" in the tablet
   * bar. "chip": a dashed + in the phone's row of chips. "icon": a + on the page's edge.
   */
  variant?: "header" | "bar" | "chip" | "icon";
  /** "icon" only: where it adds. */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // Where the mark is: a column and a place in it (one column while searching).
  const [at, setAt] = useState<[number, number]>([1, 0]);
  const listId = useId();

  const columns = useMemo<BuilderType[][]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COLUMNS.map((c) => c.flatMap((g) => g.types));
    return [
      TYPE_GROUPS.flatMap((g) => g.types).filter((t) => TYPE_NAMES[t].toLowerCase().includes(q)),
    ];
  }, [query]);
  const col = Math.min(at[0], columns.length - 1);
  const list = columns[col] ?? [];
  const row = Math.min(at[1], Math.max(list.length - 1, 0));
  const marked = list[row];
  const optionId = (c: number, t: BuilderType) => `${listId}-${c}-${t}`;

  const barred = (type: BuilderType) => anonymous && identifies(type);
  const choose = (type: BuilderType) => {
    if (barred(type)) return;
    onAdd(type);
    setOpen(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const sideways = (e.key === "ArrowLeft" || e.key === "ArrowRight") && query === "";
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = Math.max(list.length, 1);
      setAt([col, (row + (e.key === "ArrowDown" ? 1 : -1) + n) % n]);
    } else if (sideways) {
      e.preventDefault();
      const n = columns.length;
      const next = (col + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
      setAt([next, Math.min(row, (columns[next]?.length ?? 1) - 1)]);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (marked) choose(marked);
    }
  };

  const item = (c: number, t: BuilderType, k: number) => {
    const Icon = TYPE_ICONS[t];
    const on = c === col && k === row;
    return (
      // biome-ignore lint/a11y/useKeyWithClickEvents: the search box handles keys (aria-activedescendant)
      <div
        key={`${c}-${t}`}
        id={optionId(c, t)}
        role="option"
        tabIndex={-1}
        aria-selected={on}
        aria-disabled={barred(t) || undefined}
        onClick={() => choose(t)}
        onPointerMove={() => !on && setAt([c, k])}
        className={cn(
          "flex h-10 cursor-pointer items-center gap-3 rounded-lg border border-transparent px-2.5 text-sm",
          on && "border-border bg-sidebar",
          barred(t) && "cursor-not-allowed opacity-50",
        )}
      >
        <span
          className={cn(
            "grid size-[26px] shrink-0 place-items-center rounded-md text-foreground/85",
            typeTile(t),
          )}
        >
          <Icon aria-hidden className="size-3.5" strokeWidth={2} />
        </span>
        {TYPE_NAMES[t]}
      </div>
    );
  };
  const heading = (title: string): ReactNode => (
    <p
      aria-hidden
      className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-[0.04em] text-subtle-foreground uppercase"
    >
      {title}
    </p>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setQuery("");
          setAt([1, 0]);
        }
      }}
    >
      <DialogTrigger
        render={
          variant === "icon" ? (
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={label}
              title={label}
              disabled={disabled}
            />
          ) : variant === "chip" ? (
            <button
              type="button"
              aria-label="Add question"
              disabled={disabled}
              className="inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-input/60 bg-card text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-50 pointer-coarse:h-11 pointer-coarse:min-w-11"
            />
          ) : variant === "header" || variant === "bar" ? (
            <Button
              size="sm"
              variant="outline"
              aria-label="Add question"
              className={cn(
                "bg-card text-[0.8125rem]",
                variant === "header" ? "ml-auto h-[30px] px-2.5" : "h-9 px-3 font-semibold",
              )}
              disabled={disabled}
            />
          ) : (
            <Button size="sm" variant="outline" className="w-full" disabled={disabled} />
          )
        }
      >
        <PlusIcon aria-hidden className={variant === "chip" ? "size-3.5" : undefined} />
        {variant === "icon" || variant === "chip"
          ? null
          : variant === "header" || variant === "bar"
            ? "Add"
            : "Add question"}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[90dvh] gap-0 overflow-hidden rounded-[14px] p-0 sm:max-w-[1000px]"
      >
        <DialogTitle className="sr-only">Add a question</DialogTitle>
        <DialogDescription className="sr-only">
          Type to filter, use the arrow keys to move and Enter to add.
        </DialogDescription>
        <div className="flex items-center gap-3 border-b border-border py-3.5 pr-3.5 pl-[18px]">
          <SearchIcon aria-hidden className="size-[18px] shrink-0 text-subtle-foreground" />
          <input
            role="combobox"
            aria-label="Search question types"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={marked ? optionId(col, marked) : undefined}
            value={query}
            placeholder={`Search ${COUNT} question types`}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-subtle-foreground"
            onChange={(e) => {
              setQuery(e.target.value);
              setAt([0, 0]);
            }}
            onKeyDown={onKeyDown}
          />
          <DialogClose
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close"
                className="text-muted-foreground"
              />
            }
          >
            <XIcon aria-hidden className="size-4" />
          </DialogClose>
        </div>
        <div
          id={listId}
          role="listbox"
          aria-label="Question types"
          className="max-h-[65dvh] overflow-y-auto"
        >
          {query.trim() ? (
            list.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No type matches “{query}”.</p>
            ) : (
              <fieldset
                aria-label="Matches"
                className="m-0 grid min-w-0 gap-0.5 border-0 p-2.5 md:grid-cols-3"
              >
                {list.map((t, k) => item(0, t, k))}
              </fieldset>
            )
          ) : (
            <div className="grid md:grid-cols-[220px_1fr_1fr_1fr]">
              {COLUMNS.map((groups, c) => {
                let k = 0;
                return (
                  <div
                    key={groups[0]?.title}
                    className={cn(
                      "grid content-start gap-[18px] px-2.5 py-[18px]",
                      c === 0 && "border-border bg-background max-md:border-b md:border-r",
                    )}
                  >
                    {groups.map((g) => (
                      <fieldset
                        key={g.title}
                        aria-label={g.title}
                        className="m-0 min-w-0 border-0 p-0"
                      >
                        {heading(g.title)}
                        <div className="grid gap-0.5">{g.types.map((t) => item(c, t, k++))}</div>
                      </fieldset>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-border bg-background px-[18px] py-3 text-[0.8125rem]">
          {marked ? (
            <p className="min-w-0 truncate">
              <b className="font-semibold">{TYPE_NAMES[marked]}</b>
              <span className="text-muted-foreground">
                {" · "}
                {barred(marked)
                  ? "Not on an anonymous form. You can change that in Settings."
                  : TYPE_HINTS[marked]}
              </span>
            </p>
          ) : null}
          <span
            aria-hidden
            className="ml-auto hidden shrink-0 items-center gap-1 text-muted-foreground md:inline-flex"
          >
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            <Kbd>←</Kbd>
            <Kbd>→</Kbd> move
            <Kbd className="ml-3">↵</Kbd> add
            <Kbd className="ml-3">esc</Kbd> close
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-b-2 border-input/50 bg-card px-1 font-sans text-[11px] font-semibold text-muted-foreground",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
