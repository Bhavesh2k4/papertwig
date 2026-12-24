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
import { CheckIcon } from "lucide-react";
import { Radio } from "./radio";
import { usePopupTheme } from "./theme";
import type { QuestionProps } from "./types";

/**
 * A whole row a visitor can tap: 48px on a phone, 44px on a wide stage (owner's builder
 * mockups; DESIGN.md asks 44px at least). The focus ring goes round the row.
 */
export const optionRow =
  "group/opt relative flex min-h-12 cursor-pointer items-center gap-2.5 rounded-lg border border-input/40 bg-muted/30 px-3 py-2 text-[0.9375rem] leading-snug font-normal transition-colors hover:bg-muted/70 has-checked:border-foreground has-checked:bg-muted/70 has-data-checked:border-foreground has-data-checked:bg-muted/70 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 @xl:min-h-11 @xl:text-base";

/** The real radio or checkbox: invisible, stretched over the whole row, so a tap anywhere hits it. */
const cover = "absolute inset-0 m-0 size-full cursor-pointer rounded-lg opacity-0";

/** The letter box at the start of a choice row, filled ink when picked. */
const keyBox =
  "inline-flex size-[22px] shrink-0 items-center justify-center rounded border border-input/60 bg-card text-xs font-semibold text-muted-foreground group-has-checked/opt:border-foreground group-has-checked/opt:bg-foreground group-has-checked/opt:text-card group-has-data-checked/opt:border-foreground group-has-data-checked/opt:bg-foreground group-has-data-checked/opt:text-card";

const pickedMark =
  "ml-auto hidden size-4 shrink-0 group-has-checked/opt:block group-has-data-checked/opt:block";

/** A, B, C… then numbers past Z. */
const keyOf = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));

/** Choices in one column: the phone's width, 360px on a wide stage. */
const choiceList = "grid gap-2 @xl:max-w-[360px]";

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
    <div className={choiceList}>
      {options.map((o, i) => (
        <Label key={o.id} className={optionRow}>
          <Radio
            name={name}
            value={o.id}
            picked={value === o.id}
            onPick={() => onChange(o.id)}
            invalid={invalid}
            required={required}
            className={cover}
          />
          <span aria-hidden className={keyBox}>
            {keyOf(i)}
          </span>
          {o.label}
          <CheckIcon aria-hidden className={pickedMark} strokeWidth={2.2} />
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
  const list = asList(value);
  return (
    <div className={choiceList}>
      {options.map((o, i) => (
        <Label key={o.id} className={optionRow}>
          <Checkbox
            checked={list.includes(o.id)}
            onCheckedChange={(on) => onChange(toggle(list, o.id, on))}
            aria-describedby={describedBy}
            className={cover}
          />
          <span aria-hidden className={keyBox}>
            {keyOf(i)}
          </span>
          {o.label}
          <CheckIcon aria-hidden className={pickedMark} strokeWidth={2.2} />
        </Label>
      ))}
    </div>
  );
}

/**
 * A testimonial permission (Phase 8 slice 5a): the question's title is the statement; one
 * row to tick, "I agree". Ticked is `true`; unticked sends no answer.
 */
export function TestimonialConsent({
  value,
  onChange,
  describedBy,
}: QuestionProps<"testimonial_consent">) {
  return (
    <div className={choiceList}>
      <Label className={optionRow}>
        <Checkbox
          checked={value === true}
          onCheckedChange={(on) => onChange(on ? true : undefined)}
          aria-describedby={describedBy}
          className={cover}
        />
        <span aria-hidden className={keyBox}>
          {/* Empty until ticked, so an unticked box never looks agreed. */}
          <CheckIcon
            className="size-3.5 opacity-0 group-has-checked/opt:opacity-100 group-has-data-checked/opt:opacity-100"
            strokeWidth={2.4}
          />
        </span>
        I agree
      </Label>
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
      <SelectContent className="customer-look" style={usePopupTheme()}>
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
