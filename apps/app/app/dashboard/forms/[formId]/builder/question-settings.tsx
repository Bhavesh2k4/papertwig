"use client";

import type { FormDefinition, Question } from "@papertwig/core";
import { replaceQuestion, TYPE_NAMES } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import type { Edit } from "./builder";
import { Group, SelectField, SwitchField, TextField } from "./controls";
import { LogicEditor } from "./logic-editor";
import { TypeSettings } from "./type-settings";

export type Update = (patch: Partial<Question>) => void;

export function QuestionSettings({
  draft,
  question: q,
  edit,
}: {
  draft: FormDefinition;
  question: Question;
  edit: Edit;
}) {
  // Patches the question as it is in the latest draft, so quick edits never undo each other.
  const update: Update = (patch) =>
    edit((d) => {
      const now = d.questions.find((x) => x.id === q.id);
      return now ? replaceQuestion(d, { ...now, ...patch } as Question) : d;
    });
  const index = draft.questions.findIndex((x) => x.id === q.id);

  return (
    <div className="grid gap-4">
      <h2 className="font-display text-lg font-bold">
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
        <p className="text-xs text-muted-foreground">
          Id <code className="font-mono">{q.id}</code>, used in recall and logic.
        </p>
      </Group>
      <TypeSettings question={q} update={update} />
      <LogicEditor draft={draft} question={q} index={index} update={update} />
    </div>
  );
}
