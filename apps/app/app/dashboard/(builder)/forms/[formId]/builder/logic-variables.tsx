"use client";

import type { FormDefinition } from "@papertwig/core";
import {
  addVariable,
  deleteItem,
  renameItem,
  replaceVariable,
  usesOf,
} from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import type { Edit } from "./builder";
import { AddLink, CompactNumber } from "./logic-controls";
import { IdField } from "./settings-fields";

/** The form's variables beside the rules that use them: the same list as in Settings. */
export function VariablesBox({ draft, edit }: { draft: FormDefinition; edit: Edit }) {
  const vars = draft.variables ?? [];
  return (
    <section
      aria-label="Variables"
      className="overflow-hidden rounded-sm border border-border bg-card"
    >
      <header className="grid gap-0.5 border-b border-border bg-background px-4 py-3">
        <h2 className="text-sm font-semibold">Variables</h2>
        <p className="text-[0.8125rem] text-muted-foreground">
          Numbers your answers change, like a score. Same list as in Settings.
        </p>
      </header>
      {vars.length ? (
        <ul>
          {vars.map((v, k) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: by place, so the field stays through a rename
            <VariableRow key={k} draft={draft} edit={edit} variable={v} />
          ))}
        </ul>
      ) : null}
      <div className="px-4 py-1.5">
        <AddLink
          label="Add variable"
          disabled={vars.length >= L.variables}
          onClick={() => edit(addVariable)}
        >
          Add variable
        </AddLink>
      </div>
    </section>
  );
}

function VariableRow({
  draft,
  edit,
  variable: v,
}: {
  draft: FormDefinition;
  edit: Edit;
  variable: NonNullable<FormDefinition["variables"]>[number];
}) {
  const [ask, setAsk] = useState(false);
  const ref = { kind: "var", id: v.id } as const;
  const taken = new Set(
    [...draft.questions, ...(draft.hiddenFields ?? []), ...(draft.variables ?? [])].map(
      (x) => x.id,
    ),
  );
  const uses = usesOf(draft, ref).length;
  const drop = () => {
    setAsk(false);
    edit((d) => deleteItem(d, ref));
  };
  return (
    <li className="grid gap-1.5 border-b border-border px-4 py-2.5 text-sm">
      <div className="flex min-w-0 items-start gap-2">
        <div className="min-w-0 flex-1">
          <IdField
            label="Variable name"
            id={v.id}
            taken={taken}
            onRename={(to) => edit((d) => renameItem(d, ref, to))}
            className="h-9 rounded-sm px-2.5 font-sans text-sm font-normal md:text-sm pointer-coarse:h-11"
          />
        </div>
        <span className="shrink-0 leading-9 text-muted-foreground pointer-coarse:leading-11">
          starts at
        </span>
        <CompactNumber
          label={`${v.id}: starts at`}
          value={v.initial}
          onChange={(n) => n !== undefined && edit((d) => replaceVariable(d, { ...v, initial: n }))}
          className="w-16"
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Delete variable ${v.id}`}
          title="Delete"
          className="size-9 shrink-0 text-muted-foreground pointer-coarse:size-11"
          onClick={() => (uses ? setAsk(true) : drop())}
        >
          <Trash2Icon aria-hidden />
        </Button>
      </div>
      {ask ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
          {uses === 1 ? "It's used in 1 place" : `It's used in ${uses} places`}, which changes too.
          <Button size="xs" variant="outline" onClick={drop}>
            Delete
          </Button>
          <Button size="xs" variant="ghost" onClick={() => setAsk(false)}>
            Keep
          </Button>
        </div>
      ) : null}
    </li>
  );
}
