"use client";

import { OTHER_ID, otherAnswer, otherText } from "@papertwig/core/form-rules";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@papertwig/ui/components/select";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon } from "lucide-react";
import { lazy, useMemo, useState } from "react";
import {
  ChoiceRow,
  choiceList,
  cover,
  keyBox,
  OtherRow,
  optionRow,
  PickHint,
  useLimits,
} from "./choice-rows";
import { Radio } from "./radio";
import { lineTrigger } from "./stage";
import { usePopupTheme } from "./theme";
import type { QuestionProps } from "./types";
import { useShuffled } from "./use-shuffled";

const SearchSelect = lazy(() => import("./search-select"));

const asList = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

function toggle(list: string[], id: string, on: boolean): string[] {
  return on ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id);
}

type Option = { id: string; label: string };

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
  const options = useShuffled<Option>(q.options, q.shuffle === true, q.id);
  const typed = q.other && typeof value === "string" ? otherText(value) : null;
  // What was typed is still there after trying another choice.
  const [kept, setKept] = useState(typed ?? "");
  const radio = (id: string, picked: boolean, answer: string, label?: string) => (
    <Radio
      name={inputId}
      value={id}
      picked={picked}
      onPick={() => onChange(answer)}
      invalid={invalid}
      required={q.required}
      label={label}
      className={cover}
    />
  );
  return (
    <div className={choiceList} data-letters>
      {options.map((o, i) => (
        <ChoiceRow key={o.id} index={i} control={radio(o.id, value === o.id, o.id)}>
          {o.label}
        </ChoiceRow>
      ))}
      {q.other ? (
        <OtherRow
          index={options.length}
          typed={typed}
          onType={(t) => {
            setKept(t);
            onChange(otherAnswer(t));
          }}
          control={(label) => radio(OTHER_ID, typed !== null, otherAnswer(kept), label)}
        />
      ) : null}
    </div>
  );
}

export function MultipleChoice({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
}: QuestionProps<"multiple_choice">) {
  const options = useShuffled<Option>(q.options, q.shuffle === true, q.id);
  const list = asList(value);
  const other = q.other ? list.find((id) => otherText(id) !== null) : undefined;
  const typed = other === undefined ? null : otherText(other);
  const [kept, setKept] = useState(typed ?? "");
  const limits = useLimits(q, list.length, inputId, describedBy);
  const box = (picked: boolean, id: string, label?: string) => (
    <Checkbox
      checked={picked}
      disabled={limits.full && !picked}
      onCheckedChange={(on) => onChange(toggle(list, id, on))}
      aria-label={label}
      aria-describedby={limits.describedBy}
      className={cover}
    />
  );
  return (
    <div>
      <PickHint id={limits.hintId} question={q} />
      <div className={choiceList} data-letters>
        {options.map((o, i) => {
          const picked = list.includes(o.id);
          return (
            <ChoiceRow
              key={o.id}
              index={i}
              control={box(picked, o.id)}
              faded={limits.full && !picked}
            >
              {o.label}
            </ChoiceRow>
          );
        })}
        {q.other ? (
          <OtherRow
            index={options.length}
            typed={typed}
            onType={(t) => {
              setKept(t);
              onChange(list.map((id) => (id === other ? otherAnswer(t) : id)));
            }}
            control={(label) => box(typed !== null, other ?? otherAnswer(kept), label)}
            faded={limits.full && typed === null}
          />
        ) : null}
      </div>
    </div>
  );
}

/** From this many, a list is searched instead of scrolled. */
const SEARCH_FROM = 11;

export function Dropdown({
  question: q,
  value,
  onChange,
  inputId,
  labelId,
  describedBy,
  invalid,
}: QuestionProps<"dropdown">) {
  const items = useMemo(() => q.options.map((o) => ({ value: o.id, label: o.label })), [q.options]);
  const theme = usePopupTheme();
  if (items.length >= SEARCH_FROM)
    return (
      <SearchSelect
        id={inputId}
        items={items}
        value={typeof value === "string" ? value : null}
        onChange={(v) => onChange(v ?? undefined)}
        placeholder="Pick one"
        search="Search"
        className="max-w-sm"
        aria-labelledby={`${labelId} ${inputId}`}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
      />
    );
  return (
    <Select
      items={items}
      value={typeof value === "string" ? value : null}
      onValueChange={(v) => onChange(v ?? undefined)}
    >
      <SelectTrigger
        id={inputId}
        className={cn(lineTrigger, "max-w-sm")}
        aria-labelledby={`${labelId} ${inputId}`}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
      >
        <SelectValue placeholder="Pick one" />
      </SelectTrigger>
      <SelectContent className="customer-look" style={theme} alignItemWithTrigger={false}>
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
  // Large: two on a wide page, one on a phone.
  const grid = cn(
    "grid w-full gap-2 centred:justify-center",
    q.size === "large"
      ? "grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))]"
      : "grid-cols-[repeat(auto-fill,minmax(min(10rem,100%),1fr))] *:max-w-48",
  );
  const picked = asList(value);
  const limits = useLimits(q, picked.length, inputId, describedBy);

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
  return (
    <div>
      <PickHint id={limits.hintId} question={q} />
      <div className={grid}>
        {q.options.map((o) => {
          const off = limits.full && !picked.includes(o.id);
          return (
            <Label key={o.id} className={cn(card, off && "cursor-not-allowed opacity-50")}>
              {picture(o.imageId)}
              <span className="flex min-w-0 items-center gap-2 wrap-break-word">
                <Checkbox
                  checked={picked.includes(o.id)}
                  disabled={off}
                  onCheckedChange={(on) => onChange(toggle(picked, o.id, on))}
                  aria-describedby={limits.describedBy}
                />
                {o.label}
              </span>
            </Label>
          );
        })}
      </div>
    </div>
  );
}
