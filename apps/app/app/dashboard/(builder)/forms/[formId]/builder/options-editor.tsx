"use client";

import { nextId, pasteOptions } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";
import { Group } from "./controls";
import { PictureSlot } from "./picture-slot";

/** An option, row or column; picture-choice options also have their picture's upload id. */
type Option = { id: string; label: string; imageId?: string };

/**
 * Options, rows or columns: rename, add, remove (down to `min`) and reorder with buttons.
 * With `pictures`, each option also has a picture to upload (picture choice).
 */
export function OptionsEditor({
  title,
  items,
  min,
  max,
  pictures = false,
  onChange,
}: {
  title: string;
  items: Option[];
  min: number;
  max: number;
  pictures?: boolean;
  onChange: (items: Option[]) => void;
}) {
  const one = title === "Options" ? "option" : title === "Rows" ? "row" : "column";
  const set = (k: number, label: string) =>
    onChange(items.map((o, j) => (j === k ? { ...o, label } : o)));
  // By id, not position: an upload can finish after the owner has moved or removed options.
  const setImage = (id: string, imageId: string) =>
    onChange(items.map((o) => (o.id === id ? { ...o, imageId } : o)));
  const swap = (a: number, b: number) => {
    const next = [...items];
    const [x, y] = [next[a], next[b]];
    if (!x || !y) return;
    next[a] = y;
    next[b] = x;
    onChange(next);
  };
  return (
    <Group title={title === "Options" ? "Choices" : title}>
      <ol className="grid gap-1.5">
        {items.map((o, k) => (
          <li key={o.id} className="flex items-center gap-1">
            {title !== "Rows" ? (
              <span
                aria-hidden
                className="w-[18px] shrink-0 text-xs font-semibold text-subtle-foreground"
              >
                {k < 26 ? String.fromCharCode(65 + k) : k + 1}
              </span>
            ) : null}
            {pictures ? (
              <PictureSlot
                label={`${title.slice(0, -1)} ${k + 1}`}
                imageId={o.imageId}
                onUploaded={(imageId) => setImage(o.id, imageId)}
              />
            ) : null}
            <OptionInput
              label={`${title.slice(0, -1)} ${k + 1}`}
              value={o.label}
              onChange={(v) => set(k, v)}
            />
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={`Move ${one} ${k + 1} up`}
              disabled={k === 0}
              onClick={() => swap(k, k - 1)}
            >
              <ArrowUpIcon className="size-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={`Move ${one} ${k + 1} down`}
              disabled={k === items.length - 1}
              onClick={() => swap(k, k + 1)}
            >
              <ArrowDownIcon className="size-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={`Remove ${one} ${k + 1}`}
              disabled={items.length <= min}
              onClick={() => onChange(items.filter((_, j) => j !== k))}
            >
              <XIcon className="size-3.5" />
            </Button>
          </li>
        ))}
      </ol>
      <AddOptions one={one} items={items} max={max} onChange={onChange} />
    </Group>
  );
}

function OptionInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0 flex-1">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <input
        id={id}
        value={value}
        maxLength={L.optionChars}
        aria-invalid={value.trim() === "" ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full min-w-0 rounded-lg border border-input/50 bg-card px-2.5 text-[0.8125rem] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive pointer-coarse:h-11"
      />
    </div>
  );
}

/** Adds one at a time, or many: a list pasted from anywhere, one on each line. */
function AddOptions({
  one,
  items,
  max,
  onChange,
}: {
  one: "option" | "row" | "column";
  items: Option[];
  max: number;
  onChange: (items: Option[]) => void;
}) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const name = one === "option" ? "choice" : one;
  const link = "h-8 px-0 text-[0.8125rem] font-semibold text-foreground pointer-coarse:h-11";
  const paste = () => {
    const next = pasteOptions(items, text ?? "", max);
    onChange(next.items);
    setLeft(next.left);
    setText(null);
  };
  return (
    <>
      <div className="mt-1 flex items-center gap-4">
        <Button
          variant="link"
          className={link}
          disabled={items.length >= max}
          onClick={() =>
            onChange([
              ...items,
              {
                id: nextId(
                  "o",
                  items.map((o) => o.id),
                ),
                label: `New ${one}`,
              },
            ])
          }
        >
          <PlusIcon aria-hidden className="size-3.5" /> Add {name}
        </Button>
        <Button
          variant="link"
          className={link}
          aria-expanded={text !== null}
          onClick={() => {
            setLeft(0);
            setText(text === null ? "" : null);
          }}
        >
          Paste many
        </Button>
      </div>
      {text === null ? null : (
        <div className="grid gap-2">
          <Label htmlFor={id} className="text-[0.8125rem] font-normal">
            One {name} on each line
          </Label>
          <Textarea
            id={id}
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="max-h-60 min-h-28 rounded-lg border-input/50 px-2.5 py-2 text-[0.8125rem] md:text-[0.8125rem]"
          />
          <div className="flex gap-2">
            <Button size="sm" disabled={text.trim() === ""} onClick={paste}>
              Add
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setText(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      <p role="status" className="text-xs font-medium text-destructive empty:hidden">
        {left > 0 ? `${left} left out. ${max} is the most.` : ""}
      </p>
    </>
  );
}
