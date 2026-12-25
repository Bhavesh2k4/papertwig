"use client";

import type { FormDefinition, Question } from "@papertwig/core";
import {
  type BuilderType,
  changeType,
  replaceQuestion,
  TYPE_NAMES,
} from "@papertwig/core/form-edit";
import { canGoTo, readLogic } from "@papertwig/core/form-logic-view";
import { isRecallable } from "@papertwig/core/form-recall";
import { identifies, isSafeId, FORM_LIMITS as L, PREFILL_TYPES } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@papertwig/ui/components/select";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon } from "lucide-react";
import { useId } from "react";
import type { Edit } from "./builder";
import { Group, panelLabel, SelectField, Split, SwitchField, TextField } from "./controls";
import { TYPE_GROUPS, TYPE_ICONS, typeTile } from "./type-icons";
import { TypeSettings } from "./type-settings";

export type Update = (patch: Partial<Question>) => void;

/**
 * Patches a question as it is in the latest draft, so quick edits never undo each other.
 * A key patched to undefined is removed, so the saved draft holds no empty settings.
 */
export function questionUpdate(edit: Edit, id: string): Update {
  return (patch) =>
    edit((d) => {
      const now = d.questions.find((x) => x.id === id);
      if (!now) return d;
      const next: Record<string, unknown> = { ...now, ...patch };
      for (const [k, v] of Object.entries(patch)) if (v === undefined) delete next[k];
      return replaceQuestion(d, next as Question);
    });
}

const canPrefill = (q: Question) => (PREFILL_TYPES as readonly string[]).includes(q.type);

/** Types whose settings are a list editor of their own; the rest are rows in the first section. */
const LISTS = new Set<Question["type"]>([
  "single_choice",
  "multiple_choice",
  "dropdown",
  "picture_choice",
  "ranking",
  "matrix",
  "address",
  "contact",
]);

type Rule = NonNullable<Question["rules"]>[number];
/** A rule with no condition and no calculation: "Then go to" in the panel. */
const isPlainJump = (r: Rule) => !r.when && !r.set?.length && r.jump !== undefined;

// The Build tab's question panel (owner's builder mockups): its type, then rows of
// switches, the button label and prefill, a short logic summary with "Then go to", and its
// id for recall. The title and description are edited in the preview. On tablets it is
// split in two columns, with a list of choices (or the logic) on the right.
export function QuestionSettings({
  draft,
  question: q,
  edit,
  onLogic,
  columns = false,
}: {
  draft: FormDefinition;
  question: Question;
  edit: Edit;
  /** Opens the Logic tab on this question. */
  onLogic: () => void;
  columns?: boolean;
}) {
  const update = questionUpdate(edit, q.id);
  const index = draft.questions.findIndex((x) => x.id === q.id);
  const prefill = "prefill" in q ? (q.prefill ?? "") : "";
  const list = LISTS.has(q.type) ? <TypeSettings question={q} update={update} /> : null;

  const type = (
    <div className="px-4 pt-1 pb-3.5">
      <TypePicker
        type={q.type}
        anonymous={draft.settings?.anonymous ?? false}
        onChange={(type) => edit((d) => changeType(d, q.id, type))}
      />
    </div>
  );
  const basics = (
    <Group>
      <SwitchField
        label="Required"
        checked={q.required}
        onChange={(required) => update({ required })}
      />
      <SwitchField
        label="Description"
        checked={q.help !== undefined}
        onChange={(on) => update({ help: on ? (q.help ?? "") : undefined })}
      />
      {list ? null : <TypeSettings question={q} update={update} />}
    </Group>
  );
  const more =
    draft.layout === "steps" || draft.layout === "sections" || canPrefill(q) ? (
      <Group>
        {draft.layout === "steps" ? (
          <TextField
            inline
            label="Button label"
            value={q.button ?? ""}
            maxLength={L.buttonChars}
            placeholder={index === draft.questions.length - 1 ? "Submit" : "OK"}
            onChange={(v) => update({ button: v.trim() === "" ? undefined : v })}
          />
        ) : null}
        {draft.layout === "sections" ? (
          <SelectField
            label="Page"
            value={q.section ?? ""}
            onChange={(section) => update({ section: section || undefined })}
          >
            {(draft.sections ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </SelectField>
        ) : null}
        {canPrefill(q) ? (
          <TextField
            inline
            label="Prefill from link"
            value={prefill}
            maxLength={32}
            placeholder="Off"
            onChange={(v) => {
              const name = v.trim().toLowerCase();
              update({ prefill: name === "" ? undefined : name } as Partial<Question>);
            }}
            hint={`Fills this answer from a link value, like ?${prefill && isSafeId(prefill) ? prefill : "email"}=… Visitors can change it.`}
            error={
              prefill && !isSafeId(prefill)
                ? "Use 1 to 32 lower-case letters, digits, - or _."
                : undefined
            }
          />
        ) : null}
      </Group>
    ) : null;
  const logic = <LogicSummary draft={draft} question={q} update={update} onLogic={onLogic} />;
  const recall = (
    <div className="flex items-center gap-2 border-t border-border p-4 text-xs text-subtle-foreground first:border-t-0">
      <code className="rounded-[5px] bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
        {q.id}
      </code>
      {/* Matrix, file, signature and permission answers have no text to recall. */}
      {isRecallable(q) ? <>Recall its answer with {`{{q:${q.id}}}`}</> : null}
    </div>
  );

  return columns ? (
    <Split
      left={
        <>
          {type}
          {basics}
          {list ? logic : more}
        </>
      }
      right={
        <>
          {list}
          {list ? more : logic}
          {recall}
        </>
      }
    />
  ) : (
    <div>
      {type}
      {basics}
      {list}
      {more}
      {logic}
      {recall}
    </div>
  );
}

/** "Question type": a menu of every type in its group, each on its tile. */
function TypePicker({
  type,
  anonymous,
  onChange,
}: {
  type: Question["type"];
  /** Types that ask who someone is cannot be picked. */
  anonymous: boolean;
  onChange: (type: BuilderType) => void;
}) {
  const id = useId();
  const Icon = TYPE_ICONS[type];
  return (
    <div className="grid gap-2">
      <span id={id} className={panelLabel}>
        Question type
      </span>
      <Select value={type} onValueChange={(v) => v && v !== type && onChange(v as BuilderType)}>
        <SelectTrigger
          aria-labelledby={`${id} ${id}-value`}
          className="h-[38px] w-full rounded-lg border-input/50 px-2.5 text-[0.8125rem] font-semibold data-[size=default]:h-[38px]"
        >
          <span id={`${id}-value`} className="flex min-w-0 items-center gap-2.5">
            <span
              className={cn(
                "grid size-[22px] shrink-0 place-items-center rounded-md text-foreground/85",
                typeTile(type),
              )}
            >
              <Icon aria-hidden className="size-[13px]" strokeWidth={2} />
            </span>
            {TYPE_NAMES[type]}
          </span>
        </SelectTrigger>
        <SelectContent className="max-h-80">
          {TYPE_GROUPS.map((g) => (
            <SelectGroup key={g.title}>
              <SelectLabel>{g.title}</SelectLabel>
              {g.types.map((t) => {
                const ItemIcon = TYPE_ICONS[t];
                return (
                  <SelectItem
                    key={t}
                    value={t}
                    disabled={anonymous && identifies(t)}
                    className="text-[0.8125rem]"
                  >
                    <span
                      className={cn(
                        "grid size-5 shrink-0 place-items-center rounded-[5px] text-foreground/85",
                        g.tile,
                      )}
                    >
                      <ItemIcon aria-hidden className="size-3" strokeWidth={2} />
                    </span>
                    {TYPE_NAMES[t]}
                  </SelectItem>
                );
              })}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Logic at a glance: when the question shows, and where it goes next. "Then go to" edits
 * the question's one unconditional jump; conditions and calculations live in the Logic tab.
 */
function LogicSummary({
  draft,
  question: q,
  update,
  onLogic,
}: {
  draft: FormDefinition;
  question: Question;
  update: Update;
  onLogic: () => void;
}) {
  const index = draft.questions.findIndex((x) => x.id === q.id);
  const rules = q.rules ?? [];
  const plain = rules.findLast(isPlainJump)?.jump;
  const value = !plain ? "" : "ending" in plain ? `e:${plain.ending}` : `q:${plain.question}`;
  const conditional = readLogic(q).gos.length;
  return (
    <Group title="Logic">
      {q.showIf ? (
        <div className="flex min-h-9 items-center justify-between gap-3 text-[0.8125rem]">
          <span>Show this question</span>
          <span className="text-muted-foreground">
            {q.showIf.conditions.length === 1
              ? "When 1 condition matches"
              : `When ${q.showIf.match} of ${q.showIf.conditions.length} match`}
          </span>
        </div>
      ) : null}
      <SelectField
        label="Then go to"
        value={value}
        onChange={(v) => {
          const rest = rules.filter((r) => !isPlainJump(r));
          const jump: Rule["jump"] = v.startsWith("e:")
            ? { ending: v.slice(2) }
            : v.startsWith("q:")
              ? { question: v.slice(2) }
              : undefined;
          const next = jump ? [...rest, { jump }] : rest;
          update({ rules: next.length > 0 ? next : undefined });
        }}
      >
        <option value="">Next question</option>
        {draft.questions.map((x, k) =>
          k > index + 1 && canGoTo(draft, index, k) ? (
            <option key={x.id} value={`q:${x.id}`}>
              {k + 1}. {x.label}
            </option>
          ) : null,
        )}
        {(draft.endings ?? []).map((e) => (
          <option key={e.id} value={`e:${e.id}`}>
            Ending: {e.title}
          </option>
        ))}
      </SelectField>
      {conditional > 0 ? (
        <div className="flex min-h-9 items-center justify-between gap-3 text-[0.8125rem]">
          <span>Rules</span>
          <span className="text-muted-foreground">
            {conditional === 1 ? "1 rule" : `${conditional} rules`}
          </span>
        </div>
      ) : null}
      <Button
        variant="link"
        className="h-8 justify-self-start px-0 text-[0.8125rem] font-semibold text-foreground"
        onClick={onLogic}
      >
        <PlusIcon aria-hidden className="size-3.5" /> Add rule
      </Button>
    </Group>
  );
}
