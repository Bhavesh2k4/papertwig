"use client";

import type { FormDefinition, Question } from "@papertwig/core";
import { replaceQuestion, TYPE_NAMES } from "@papertwig/core/form-edit";
import { isSafeId, FORM_LIMITS as L, PREFILL_TYPES } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { GitBranchIcon } from "lucide-react";
import type { Edit } from "./builder";
import { Group, SelectField, SwitchField, TextField } from "./controls";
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

export function QuestionSettings({
  draft,
  question: q,
  edit,
  onLogic,
}: {
  draft: FormDefinition;
  question: Question;
  edit: Edit;
  /** Opens the Logic tab on this question. */
  onLogic: () => void;
}) {
  const update = questionUpdate(edit, q.id);
  const index = draft.questions.findIndex((x) => x.id === q.id);
  const rules = (q.rules?.length ?? 0) + (q.showIf ? 1 : 0);
  const prefill = "prefill" in q ? (q.prefill ?? "") : "";

  return (
    <div className="grid gap-4">
      <h2 className="text-sm font-semibold">
        Question {index + 1} · {TYPE_NAMES[q.type]}
      </h2>
      <Group title="Question">
        <TextField
          label="Question text"
          value={q.label}
          maxLength={L.labelChars}
          onChange={(label) => update({ label })}
          hint={
            <>
              Show an earlier answer with {"{{q:id}}"}, such as {"{{q:q1}}"}; a hidden field with{" "}
              {"{{h:id}}"}.
            </>
          }
        />
        <TextField
          label="Help text"
          value={q.help ?? ""}
          maxLength={L.helpChars}
          placeholder="Optional"
          multiline
          onChange={(help) => update({ help: help === "" ? undefined : help })}
        />
        <SwitchField
          label="Required"
          checked={q.required}
          onChange={(required) => update({ required })}
        />
        {draft.layout === "sections" ? (
          <SelectField
            label="Section"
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
        {draft.layout === "steps" ? (
          <TextField
            label="Button label"
            value={q.button ?? ""}
            maxLength={L.buttonChars}
            placeholder={index === draft.questions.length - 1 ? "Submit" : "Next"}
            onChange={(v) => update({ button: v.trim() === "" ? undefined : v })}
            hint="Shown on this question's button."
          />
        ) : null}
        <p className="text-xs text-muted-foreground">
          Id <code className="font-mono">{q.id}</code>, used in recall and logic.
        </p>
      </Group>
      <TypeSettings question={q} update={update} />
      {canPrefill(q) ? (
        <Group title="Prefill from link">
          <TextField
            label="Link name"
            value={prefill}
            maxLength={32}
            placeholder="Off"
            onChange={(v) => {
              const name = v.trim().toLowerCase();
              update({ prefill: name === "" ? undefined : name } as Partial<Question>);
            }}
            hint={
              prefill && isSafeId(prefill)
                ? `A link ending ?${prefill}=… fills this answer in. Visitors can change it.`
                : prefill
                  ? "Use 1 to 32 lower-case letters, digits, - or _."
                  : "Name a value in the form's link to fill this answer in."
            }
          />
        </Group>
      ) : null}
      <Group title="Logic">
        <p className="text-sm text-muted-foreground">
          {rules === 0
            ? "No logic on this question."
            : rules === 1
              ? "1 condition or rule."
              : `${rules} conditions and rules.`}
        </p>
        <Button variant="outline" size="sm" className="justify-self-start" onClick={onLogic}>
          <GitBranchIcon aria-hidden /> Edit in Logic
        </Button>
      </Group>
    </div>
  );
}
