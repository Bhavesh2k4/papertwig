"use client";

import type { FormDefinition } from "@papertwig/core";
import { EMBED_SITE_PROBLEM, embedSitesProblem } from "@papertwig/core/embed-sites";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { Switch } from "@papertwig/ui/components/switch";
import { cn } from "@papertwig/ui/lib/utils";
import { type ReactNode, useId, useState } from "react";
import type { Edit } from "./builder";
import { PasswordSetting } from "./password-setting";
import { fieldLook, SettingRow } from "./setting-row";
import { UpgradeTag } from "./upgrade-tag";

// Settings › Access (Phase 10; owner's pick, 2026-12-25): when the form takes responses, who
// can answer and where it can be shown, in three columns. These take effect when the form is
// published; the password applies at once (it is not part of the form's versions).
export function AccessSettings({
  formId,
  draft,
  edit,
  hasPassword,
  plan,
}: {
  formId: string;
  draft: FormDefinition;
  edit: Edit;
  hasPassword: boolean;
  plan: PlanKey;
}) {
  const s = settingsOf(draft);
  const canSave = hasFeature(plan, "savedAnswers");
  const set = (patch: Parameters<typeof setSettings>[1]) => edit((d) => setSettings(d, patch));
  return (
    <div className="grid overflow-hidden rounded-sm border border-border bg-card @3xl:grid-cols-3">
      <Column title="Availability">
        <SwitchRow
          label="Accept responses"
          note="Turn off to close the form."
          on={!s.closed}
          onChange={(on) => set({ closed: on ? undefined : true })}
        />
        <ClosingDate value={s.closeAt} onChange={(closeAt) => set({ closeAt })} />
        <ResponseLimit value={s.maxResponses} onChange={(maxResponses) => set({ maxResponses })} />
      </Column>
      <Column title="Visitors">
        <PasswordSetting formId={formId} initial={hasPassword} />
        <SwitchRow
          label="One response per person"
          note="We check the browser, so someone in a private window can answer again."
          on={s.onePerPerson}
          onChange={(on) => set({ onePerPerson: on || undefined })}
        />
        <SwitchRow
          label="Keep unfinished answers"
          note="In their own browser, for a week. Turn off for a shared computer."
          tag={canSave ? undefined : <UpgradeTag feature="keeping unfinished answers" />}
          on={canSave && s.saveAnswers}
          onChange={canSave ? (on) => set({ saveAnswers: on ? undefined : false }) : undefined}
        />
      </Column>
      <Column title="Embedding">
        <EmbedSites
          sites={s.embedSites}
          onChange={(sites) => set({ embedSites: sites.length > 0 ? sites : undefined })}
        />
      </Column>
    </div>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="border-border not-first:border-t @3xl:not-first:border-t-0 @3xl:not-first:border-l"
    >
      <h3 id={id} className="border-b border-border bg-background px-5 py-3 text-sm font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Off, or on with a date: it starts a week from now, so it is never on and empty by itself. */
function ClosingDate({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const id = useId();
  const [on, setOn] = useState(value !== undefined);
  return (
    <SwitchRow
      label="Close on a date"
      on={on}
      onChange={(next) => {
        setOn(next);
        onChange(next ? new Date(Date.now() + WEEK_MS).toISOString() : undefined);
      }}
    >
      {on ? (
        <Field
          id={id}
          label="Date and time"
          error={value ? null : "Pick a date, or turn this off."}
        >
          <input
            id={id}
            type="datetime-local"
            aria-invalid={value ? undefined : true}
            aria-describedby={`${id}-hint`}
            value={value ? toLocalInput(value) : ""}
            onChange={(e) =>
              onChange(e.target.value ? new Date(e.target.value).toISOString() : undefined)
            }
            className={cn(fieldLook, "w-[200px]")}
          />
        </Field>
      ) : null}
    </SwitchRow>
  );
}

/** Off, or on with a number, which starts at 100. */
function ResponseLimit({
  value,
  onChange,
}: {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}) {
  const id = useId();
  const [on, setOn] = useState(value !== undefined);
  return (
    <SwitchRow
      label="Limit responses"
      on={on}
      onChange={(next) => {
        setOn(next);
        onChange(next ? 100 : undefined);
      }}
    >
      {on ? (
        <Field
          id={id}
          label="Number of responses"
          error={value ? null : "Enter a number, or turn this off."}
        >
          <input
            id={id}
            type="number"
            inputMode="numeric"
            aria-invalid={value ? undefined : true}
            aria-describedby={`${id}-hint`}
            min={1}
            max={L.maxResponses}
            value={value ?? ""}
            onChange={(e) => {
              const n = Math.floor(Number(e.target.value));
              onChange(n >= 1 ? Math.min(n, L.maxResponses) : undefined);
            }}
            className={cn(fieldLook, "w-[120px]")}
          />
        </Field>
      ) : null}
    </SwitchRow>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error: string | null;
  children: ReactNode;
}) {
  return (
    <div className="grid justify-items-start gap-1.5">
      <label htmlFor={id} className="text-[0.8125rem] font-medium">
        {label}
      </label>
      {children}
      <p
        id={`${id}-hint`}
        role="status"
        className={cn("text-xs", error ? "text-destructive" : "text-subtle-foreground")}
      >
        {error ?? hint ?? ""}
      </p>
    </div>
  );
}

/** A setting that is on or off; without `onChange` it is not built yet. */
function SwitchRow({
  label,
  note,
  tag,
  on,
  onChange,
  children,
}: {
  label: string;
  note?: string;
  tag?: ReactNode;
  on: boolean;
  onChange?: (on: boolean) => void;
  /** What it needs once it is on. */
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <SettingRow
      label={label}
      htmlFor={id}
      note={note}
      noteId={`${id}-note`}
      tag={tag}
      control={
        <Switch
          id={id}
          size="xs"
          aria-describedby={note ? `${id}-note` : undefined}
          checked={on}
          disabled={!onChange}
          onCheckedChange={onChange}
          className="rounded-sm [&_span]:rounded-[3px]"
        />
      }
    >
      {children}
    </SettingRow>
  );
}

/**
 * Which sites may show the form in a frame (Phase 5 slice 1): any, or only those listed, one
 * per line. What was typed is kept while "Any website" is picked. An empty list still means any
 * site (core embed-sites.ts), so picking "Only these" says so until there is one. The server
 * checks each entry again on save.
 */
function EmbedSites({
  sites,
  onChange,
}: {
  sites: readonly string[];
  onChange: (sites: string[]) => void;
}) {
  const id = useId();
  const [text, setText] = useState(() => sites.join("\n"));
  const [listed, setListed] = useState(sites.length > 0);
  const entries = linesOf(text);
  const bad = embedSitesProblem(entries);
  const error =
    entries.length > L.embedSites
      ? `List ${L.embedSites} websites or fewer.`
      : bad !== null
        ? `“${bad}”: ${EMBED_SITE_PROBLEM}`
        : null;
  const pick = (only: boolean) => {
    setListed(only);
    onChange(only ? entries : []);
  };
  return (
    <fieldset className="grid gap-3 px-5 py-4">
      <legend className="float-left text-sm font-medium">Which websites can show this form?</legend>
      <div className="clear-both grid gap-2">
        {([false, true] as const).map((only) => (
          <label key={String(only)} className="flex w-fit items-center gap-2.5 text-[0.8125rem]">
            <input
              type="radio"
              name={id}
              checked={listed === only}
              onChange={() => pick(only)}
              className="size-4 accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
            {only ? "Only these websites" : "Any website"}
          </label>
        ))}
      </div>
      {listed ? (
        <Field
          id={id}
          label="Websites, one per line"
          hint={
            entries.length === 0
              ? "Add at least one. Until then, any website can show the form."
              : "Use *.example.com for its subdomains."
          }
          error={error}
        >
          <textarea
            id={id}
            aria-describedby={`${id}-hint`}
            aria-invalid={error ? true : undefined}
            value={text}
            maxLength={L.embedSites * 260}
            placeholder="example.com"
            onChange={(e) => {
              setText(e.target.value);
              onChange(linesOf(e.target.value));
            }}
            className={cn(
              fieldLook,
              "h-auto min-h-[76px] w-full resize-none py-2 field-sizing-content",
            )}
          />
        </Field>
      ) : null}
    </fieldset>
  );
}

const WEEK_MS = 7 * 86_400_000;

const linesOf = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");

/** `2026-12-20T10:00` in the browser's time zone, for a datetime-local input. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
