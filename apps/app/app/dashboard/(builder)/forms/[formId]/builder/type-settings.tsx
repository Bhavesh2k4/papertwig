"use client";

import type { Question } from "@papertwig/core";
import {
  ADDRESS_PARTS,
  CONTACT_PARTS,
  FILE_KINDS,
  FORM_LIMITS as L,
  MAX_FILE_BYTES,
  NPS_ENDS,
  PLACEHOLDERS,
  RATING_ICONS,
} from "@papertwig/core/form-rules";
import type { FormKind } from "@papertwig/core/form-templates";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import { COUNTRIES } from "@papertwig/ui/countries";
import { useId } from "react";
import { Group, NumberField, panelLabel, SelectField, SwitchField, TextField } from "./controls";
import { OptionsEditor } from "./options-editor";
import type { Update } from "./question-settings";
import { UpgradeTag } from "./upgrade-tag";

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

/** What the empty answer box shows. Cleared, it is the standard one again. */
function PlaceholderField({
  question: q,
  update,
}: {
  question: Extract<Question, { type: keyof typeof PLACEHOLDERS }>;
  update: Update;
}) {
  return (
    <TextField
      label="Placeholder"
      value={q.placeholder ?? ""}
      maxLength={L.placeholderChars}
      placeholder={PLACEHOLDERS[q.type]}
      onChange={(v) => update({ placeholder: v.trim() === "" ? undefined : v })}
    />
  );
}

const COUNTRY_OPTIONS = COUNTRIES.map((c) => (
  <option key={c.value} value={c.value}>
    {c.label}
  </option>
));

/** The country a phone number starts on. */
function CountryField({ value, update }: { value: string | undefined; update: Update }) {
  return (
    <SelectField
      label="Starting country"
      value={value ?? ""}
      onChange={(v) => update({ country: v || undefined })}
      hint="The country code already picked. Visitors can change it."
    >
      <option value="">Visitor’s own</option>
      {COUNTRY_OPTIONS}
    </SelectField>
  );
}

function UnitField({ value, update }: { value: string | undefined; update: Update }) {
  return (
    <TextField
      inline
      label="Unit"
      placeholder="None"
      value={value ?? ""}
      maxLength={L.unitChars}
      onChange={(v) => update({ unit: v.trim() === "" ? undefined : v })}
      hint="Shown with the number, like ₹, kg or %. Thousands then get a comma."
    />
  );
}

/** The words under a scale's two ends. */
function EndFields({
  question: q,
  standard = ["Optional", "Optional"],
  update,
}: {
  question: { startLabel?: string; endLabel?: string };
  standard?: readonly [string, string];
  update: Update;
}) {
  return (
    <>
      <TextField
        inline
        label="Low end label"
        placeholder={standard[0]}
        value={q.startLabel ?? ""}
        maxLength={L.optionChars}
        onChange={(v) => update({ startLabel: v === "" ? undefined : v })}
      />
      <TextField
        inline
        label="High end label"
        placeholder={standard[1]}
        value={q.endLabel ?? ""}
        maxLength={L.optionChars}
        onChange={(v) => update({ endLabel: v === "" ? undefined : v })}
      />
    </>
  );
}

function PickFields({
  question: q,
  update,
}: {
  question: { minPicks?: number; maxPicks?: number };
  update: Update;
}) {
  return (
    <>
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
    </>
  );
}

function ExtraFields({
  question: q,
  update,
}: {
  question: { other?: true; shuffle?: true };
  update: Update;
}) {
  return (
    <>
      <SwitchField
        label="“Other”"
        checked={q.other === true}
        onChange={(on) => update({ other: on || undefined })}
        hint="A last choice where visitors type their own answer."
      />
      <SwitchField
        label="Random order"
        checked={q.shuffle === true}
        onChange={(on) => update({ shuffle: on || undefined })}
        hint="Each visitor sees the choices in a different order. “Other” stays last."
      />
    </>
  );
}

const SHAPES = { star: "Stars", heart: "Hearts", thumb: "Thumbs" } as const;

// Settings that only some question types have. The server checks each against the
// type's schema on save. Simple types give rows for the panel's first section; list
// editors (options, rows, parts) are sections of their own (question-settings.tsx).
export function TypeSettings({
  question: q,
  update,
  plan,
  kind,
}: {
  question: Question;
  update: Update;
  plan: PlanKey;
  kind: FormKind;
}) {
  const canVerify = hasFeature(plan, "verifyEmail");
  switch (q.type) {
    case "short_text":
    case "long_text": {
      const most = q.type === "short_text" ? L.shortAnswerChars : L.longAnswerChars;
      return (
        <>
          <PlaceholderField question={q} update={update} />
          <NumberField
            label="Fewest characters"
            optional
            min={1}
            max={q.maxLength ?? most}
            value={q.minLength}
            onChange={(minLength) => update({ minLength })}
          />
          <NumberField
            label="Most characters"
            optional
            min={1}
            max={most}
            value={q.maxLength}
            onChange={(maxLength) => update({ maxLength })}
            hint="Visitors see a count as they type, like 12 / 50."
          />
        </>
      );
    }
    case "email":
      return (
        <>
          <PlaceholderField question={q} update={update} />
          <SwitchField
            label="Only business emails"
            checked={q.businessOnly === true}
            onChange={(b) => update({ businessOnly: b || undefined })}
            hint="Blocks Gmail, Yahoo and other personal addresses."
          />
          {/* A waitlist already confirms by a link it emails; one switched on can still go off. */}
          {kind === "waitlist" && !q.verify ? null : (
            <SwitchField
              label="Verify email"
              tag={canVerify ? undefined : <UpgradeTag feature="verifying emails" />}
              checked={q.verify === true}
              disabled={!canVerify && !q.verify}
              onChange={(v) => update({ verify: v || undefined })}
              hint="Emails them a 6-digit code to type before they can continue."
            />
          )}
        </>
      );
    case "phone":
      return <CountryField value={q.country} update={update} />;
    case "number":
      return (
        <>
          <PlaceholderField question={q} update={update} />
          <UnitField value={q.unit} update={update} />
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
          <SwitchField
            label="Block past days"
            checked={q.noPast === true}
            onChange={(on) => update({ noPast: on || undefined })}
          />
          <SwitchField
            label="Block weekends"
            checked={q.noWeekends === true}
            onChange={(on) => update({ noWeekends: on || undefined })}
          />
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
          {q.type === "contact" && q.parts.phone ? (
            <CountryField value={q.country} update={update} />
          ) : null}
        </Group>
      );
    }
    case "single_choice":
      return (
        <>
          <OptionsEditor
            title="Options"
            items={q.options}
            min={1}
            max={L.options}
            onChange={(options) => update({ options })}
          />
          <Group>
            <ExtraFields question={q} update={update} />
          </Group>
        </>
      );
    case "dropdown":
    case "ranking":
      return (
        <OptionsEditor
          title="Options"
          items={q.options}
          min={q.type === "ranking" ? 2 : 1}
          max={q.type === "dropdown" ? L.dropdownOptions : L.rankingOptions}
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
          <Group>
            <ExtraFields question={q} update={update} />
            <PickFields question={q} update={update} />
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
          <Group>
            <SwitchField
              label="Several picks"
              checked={q.multiple}
              onChange={(multiple) => update({ multiple })}
            />
            {q.multiple ? <PickFields question={q} update={update} /> : null}
            <SwitchField
              label="Large pictures"
              checked={q.size === "large"}
              onChange={(on) => update({ size: on ? "large" : undefined })}
            />
          </Group>
        </>
      );
    case "rating": {
      const shape = q.icon ?? "star";
      return (
        <>
          <SelectField
            label="Shape"
            value={shape}
            onChange={(v) => update({ icon: RATING_ICONS.find((i) => i === v) })}
          >
            {(["star", ...RATING_ICONS] as const).map((i) => (
              <option key={i} value={i}>
                {SHAPES[i]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={SHAPES[shape]}
            value={String(q.scale)}
            onChange={(v) => update({ scale: Number(v) })}
          >
            {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </SelectField>
        </>
      );
    }
    case "nps":
      return <EndFields question={q} standard={NPS_ENDS} update={update} />;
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
          <EndFields question={q} update={update} />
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
          <UnitField value={q.unit} update={update} />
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
