"use client";

import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@papertwig/ui/components/select";
import { cn } from "cn";
import { Radio } from "./radio";
import type { QuestionProps } from "./types";

/** A whole row a visitor can tap: 44px tall at least (DESIGN.md, public pages). */
export const optionRow =
  "flex min-h-11 font-normal leading-normal cursor-pointer items-center gap-3 rounded-xl border-2 border-input bg-card px-4 py-2 text-base has-checked:border-foreground has-checked:bg-tool-soft has-data-checked:border-foreground has-data-checked:bg-tool-soft";

const asList = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

function toggle(list: string[], id: string, on: boolean): string[] {
  return on ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id);
}

type Option = { id: string; label: string };

function Radios({
  name,
  options,
  value,
  onChange,
  invalid,
  required,
}: {
  name: string;
  options: readonly Option[];
  value: unknown;
  onChange: (v: unknown) => void;
  invalid: boolean;
  required: boolean;
}) {
  return (
    <div className="grid gap-2">
      {options.map((o) => (
        <Label key={o.id} className={optionRow}>
          <Radio
            name={name}
            value={o.id}
            picked={value === o.id}
            onPick={() => onChange(o.id)}
            invalid={invalid}
            required={required}
          />
          {o.label}
        </Label>
      ))}
    </div>
  );
}

function Checks({
  options,
  value,
  onChange,
  describedBy,
}: {
  options: readonly Option[];
  value: unknown;
  onChange: (v: unknown) => void;
  describedBy: string | undefined;
}) {
  const picked = asList(value);
  return (
    <div className="grid gap-2">
      {options.map((o) => (
        <Label key={o.id} className={optionRow}>
          <Checkbox
            checked={picked.includes(o.id)}
            onCheckedChange={(on) => onChange(toggle(picked, o.id, on))}
            aria-describedby={describedBy}
          />
          {o.label}
        </Label>
      ))}
    </div>
  );
}

export function SingleChoice({
  question: q,
  value,
  onChange,
  inputId,
  invalid,
}: QuestionProps<"single_choice">) {
  return (
    <Radios
      name={inputId}
      options={q.options}
      value={value}
      onChange={onChange}
      invalid={invalid}
      required={q.required}
    />
  );
}

export function MultipleChoice({
  question: q,
  value,
  onChange,
  describedBy,
}: QuestionProps<"multiple_choice">) {
  return <Checks options={q.options} value={value} onChange={onChange} describedBy={describedBy} />;
}

export function Dropdown({
  question: q,
  value,
  onChange,
  inputId,
  labelId,
  describedBy,
  invalid,
}: QuestionProps<"dropdown">) {
  const items = q.options.map((o) => ({ value: o.id, label: o.label }));
  return (
    <Select
      items={items}
      value={typeof value === "string" ? value : null}
      onValueChange={(v) => onChange(v ?? undefined)}
    >
      <SelectTrigger
        id={inputId}
        className="h-11 w-full max-w-sm"
        aria-labelledby={`${labelId} ${inputId}`}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
      >
        <SelectValue placeholder="Pick one" />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function PictureChoice({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
  imageUrl,
}: QuestionProps<"picture_choice">) {
  const card = cn(optionRow, "flex-col items-stretch gap-2 p-2");
  // An option still waiting for its picture (only in the builder's preview) shows a blank.
  const picture = (imageId: string | undefined) =>
    imageUrl && imageId ? (
      <img
        src={imageUrl(imageId)}
        alt=""
        loading="lazy"
        className="aspect-square w-full rounded-lg bg-muted object-cover"
      />
    ) : (
      <span className="aspect-square w-full rounded-lg bg-muted" />
    );
  // Columns follow the space the form has, not the viewport: the builder's preview is a
  // narrow column on a wide screen. Cards of 10 to 12rem (the cap is on the card: auto-fill
  // counts columns by a fixed maximum): one in the preview, two on a phone, three on a
  // wide page.
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(min(10rem,100%),1fr))] gap-2 *:max-w-48";

  if (!q.multiple) {
    return (
      <div className={grid}>
        {q.options.map((o) => (
          <Label key={o.id} className={card}>
            {picture(o.imageId)}
            <span className="flex min-w-0 items-center gap-2 wrap-break-word">
              <Radio
                name={inputId}
                value={o.id}
                picked={value === o.id}
                onPick={() => onChange(o.id)}
                invalid={invalid}
                required={q.required}
              />
              {o.label}
            </span>
          </Label>
        ))}
      </div>
    );
  }
  const picked = asList(value);
  return (
    <div className={grid}>
      {q.options.map((o) => (
        <Label key={o.id} className={card}>
          {picture(o.imageId)}
          <span className="flex min-w-0 items-center gap-2 wrap-break-word">
            <Checkbox
              checked={picked.includes(o.id)}
              onCheckedChange={(on) => onChange(toggle(picked, o.id, on))}
              aria-describedby={describedBy}
            />
            {o.label}
          </span>
        </Label>
      ))}
    </div>
  );
}
