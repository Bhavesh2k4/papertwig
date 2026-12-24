"use client";

import type { Question } from "@papertwig/core";
import { nextId } from "@papertwig/core/form-edit";
import {
  ADDRESS_PARTS,
  CONTACT_PARTS,
  FILE_KINDS,
  FORM_LIMITS as L,
  MAX_FILE_BYTES,
} from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "lucide-react";
import { useId } from "react";
import { Group, NumberField, panelLabel, SelectField, SwitchField, TextField } from "./controls";
import { PictureSlot } from "./picture-slot";
import type { Update } from "./question-settings";
import { Tag } from "./upgrade-tag";

/** An option, row or column; picture-choice options also have their picture's upload id. */
type Option = { id: string; label: string; imageId?: string };

const PART_NAMES: Record<string, string> = {
  line1: "Address line 1",
  line2: "Address line 2",
  city: "City",
  region: "State or region",
  postcode: "Postcode",
  country: "Country",
  name: "Name",
  email: "Email",
  phone: "Phone",
};
const KIND_NAMES = { image: "Images", pdf: "PDF", document: "Office documents" } as const;
const MB = 1024 * 1024;

// Settings that only some question types have. The server checks each against the
// type's schema on save. Simple types give rows for the panel's first section; list
// editors (options, rows, parts) are sections of their own (question-settings.tsx).
export function TypeSettings({ question: q, update }: { question: Question; update: Update }) {
  switch (q.type) {
    case "short_text":
    case "long_text":
      return (
        <NumberField
          label="Most characters"
          optional
          min={1}
          max={q.type === "short_text" ? L.shortAnswerChars : L.longAnswerChars}
          value={q.maxLength}
          onChange={(maxLength) => update({ maxLength })}
          hint="Leave empty for the standard limit."
        />
      );
    case "email":
      return (
        <>
          <SwitchField
            label="Only business emails"
            checked={q.businessOnly === true}
            onChange={(b) => update({ businessOnly: b || undefined })}
            hint="Blocks Gmail, Yahoo and other personal addresses."
          />
          <SwitchField
            label="Verify email"
            tag={<Tag>Coming soon</Tag>}
            checked={false}
            disabled
            onChange={() => {}}
            hint="Sends a one-time code before they can continue."
          />
        </>
      );
    case "number":
      return (
        <>
          <NumberField label="Lowest" optional value={q.min} onChange={(min) => update({ min })} />
          <NumberField label="Highest" optional value={q.max} onChange={(max) => update({ max })} />
          <SwitchField
            label="Whole numbers only"
            checked={q.integer}
            onChange={(integer) => update({ integer })}
          />
        </>
      );
    case "date":
      return (
        <>
          <DateField label="Earliest" value={q.min} onChange={(min) => update({ min })} />
          <DateField label="Latest" value={q.max} onChange={(max) => update({ max })} />
        </>
      );
    case "address":
    case "contact": {
      const names = q.type === "address" ? ADDRESS_PARTS : CONTACT_PARTS;
      const parts = q.parts as Partial<Record<string, "optional" | "required">>;
      return (
        <Group title="Parts">
          {names.map((part) => (
            <SelectField
              key={part}
              label={PART_NAMES[part] ?? part}
              value={parts[part] ?? "off"}
              onChange={(mode) => {
                const next = { ...parts };
                if (mode === "off") delete next[part];
                else next[part] = mode as "optional" | "required";
                update({ parts: next } as Partial<Question>);
              }}
            >
              <option value="off">Not asked</option>
              <option value="optional">Optional</option>
              <option value="required">Required</option>
            </SelectField>
          ))}
        </Group>
      );
    }
    case "single_choice":
    case "dropdown":
    case "ranking":
      return (
        <OptionsEditor
          title="Options"
          items={q.options}
          min={q.type === "ranking" ? 2 : 1}
          max={
            q.type === "dropdown"
              ? L.dropdownOptions
              : q.type === "ranking"
                ? L.rankingOptions
                : L.options
          }
          onChange={(options) => update({ options })}
        />
      );
    case "multiple_choice":
      return (
        <>
          <OptionsEditor
            title="Options"
            items={q.options}
            min={1}
            max={L.options}
            onChange={(options) => update({ options })}
          />
          <Group title="Picks">
            <NumberField
              label="Fewest picks"
              optional
              min={1}
              value={q.minPicks}
              onChange={(minPicks) => update({ minPicks })}
            />
            <NumberField
              label="Most picks"
              optional
              min={1}
              value={q.maxPicks}
              onChange={(maxPicks) => update({ maxPicks })}
            />
          </Group>
        </>
      );
    case "picture_choice":
      return (
        <>
          <OptionsEditor
            title="Options"
            items={q.options}
            min={1}
            max={L.options}
            pictures
            onChange={(options) => update({ options })}
          />
          <Group title="Picks">
            <SwitchField
              label="Several picks"
              checked={q.multiple}
              onChange={(multiple) => update({ multiple })}
            />
          </Group>
        </>
      );
    case "rating":
      return (
        <SelectField
          label="Stars"
          value={String(q.scale)}
          onChange={(v) => update({ scale: Number(v) })}
        >
          {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </SelectField>
      );
    case "opinion_scale":
      return (
        <>
          <SelectField
            label="Starts at"
            value={String(q.start)}
            onChange={(v) => update({ start: v === "0" ? 0 : 1 })}
          >
            <option value="0">0</option>
            <option value="1">1</option>
          </SelectField>
          <SelectField
            label="Ends at"
            value={String(q.end)}
            onChange={(v) => update({ end: Number(v) })}
          >
            {[5, 6, 7, 8, 9, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </SelectField>
          <TextField
            inline
            label="Low end label"
            placeholder="Optional"
            value={q.startLabel ?? ""}
            maxLength={L.optionChars}
            onChange={(v) => update({ startLabel: v === "" ? undefined : v })}
          />
          <TextField
            inline
            label="High end label"
            placeholder="Optional"
            value={q.endLabel ?? ""}
            maxLength={L.optionChars}
            onChange={(v) => update({ endLabel: v === "" ? undefined : v })}
          />
        </>
      );
    case "slider":
      return (
        <>
          <NumberField
            label="Lowest"
            value={q.min}
            onChange={(min) => min !== undefined && update({ min })}
          />
          <NumberField
            label="Highest"
            value={q.max}
            onChange={(max) => max !== undefined && update({ max })}
          />
          <NumberField
            label="Step"
            value={q.step}
            onChange={(step) => step !== undefined && update({ step })}
            hint={`The range must split into at most ${L.sliderSteps} equal steps.`}
          />
        </>
      );
    case "matrix":
      return (
        <>
          <OptionsEditor
            title="Rows"
            items={q.rows}
            min={1}
            max={L.matrixRows}
            onChange={(rows) => update({ rows })}
          />
          <OptionsEditor
            title="Columns"
            items={q.columns}
            min={2}
            max={L.matrixColumns}
            onChange={(columns) => update({ columns })}
          />
          <Group title="Answers">
            <SwitchField
              label="Several per row"
              checked={q.multiple}
              onChange={(multiple) => update({ multiple })}
            />
          </Group>
        </>
      );
    case "file_upload":
      return (
        <>
          <SelectField
            label="Most files"
            value={String(q.maxFiles)}
            onChange={(v) => update({ maxFiles: Number(v) })}
          >
            {Array.from({ length: L.filesPerQuestion }, (_, k) => k + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </SelectField>
          <NumberField
            label="Largest file (MB)"
            min={1}
            max={Math.floor(MAX_FILE_BYTES / MB)}
            value={Math.round((q.maxFileBytes / MB) * 100) / 100}
            onChange={(mb) =>
              mb !== undefined && mb > 0 && update({ maxFileBytes: Math.round(mb * MB) })
            }
            hint="Your plan's limit is checked when you publish."
          />
          <KindsField kinds={q.kinds} onChange={(kinds) => update({ kinds })} />
        </>
      );
    default:
      return null;
  }
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <Label htmlFor={id} className="text-[0.8125rem] font-normal">
        {label}
      </Label>
      <input
        id={id}
        type="date"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || undefined)}
        className="h-8 w-[140px] rounded-lg border border-input/50 bg-card px-2.5 text-[0.8125rem] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
      />
    </div>
  );
}

function KindsField({
  kinds,
  onChange,
}: {
  kinds: (typeof FILE_KINDS)[number][];
  onChange: (kinds: (typeof FILE_KINDS)[number][]) => void;
}) {
  return (
    <fieldset className="mt-2 grid gap-2">
      <legend className={`mb-2 ${panelLabel}`}>Allowed files</legend>
      {FILE_KINDS.map((kind) => {
        const on = kinds.includes(kind);
        return (
          <Label key={kind} className="flex items-center gap-2 text-[0.8125rem] font-normal">
            <Checkbox
              checked={on}
              // At least one kind stays allowed.
              disabled={on && kinds.length === 1}
              onCheckedChange={(c) =>
                onChange(c ? [...kinds, kind] : kinds.filter((k) => k !== kind))
              }
            />
            {KIND_NAMES[kind]}
          </Label>
        );
      })}
    </fieldset>
  );
}

/**
 * Options, rows or columns: rename, add, remove (down to `min`) and reorder with buttons.
 * With `pictures`, each option also has a picture to upload (picture choice).
 */
function OptionsEditor({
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
      <Button
        variant="link"
        className="mt-1 h-8 justify-self-start px-0 text-[0.8125rem] font-semibold text-foreground"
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
        <PlusIcon aria-hidden className="size-3.5" /> Add {one === "option" ? "choice" : one}
      </Button>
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
