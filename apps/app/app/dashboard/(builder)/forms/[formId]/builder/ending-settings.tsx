"use client";

import type { FormDefinition } from "@papertwig/core";
import { replaceEnding } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import type { Edit } from "./builder";
import { Group, SelectField, SwitchField, TextField } from "./controls";
import { CoverSlot } from "./picture-slot";
import { PlanBadge } from "./plan-badge";

type Ending = NonNullable<FormDefinition["endings"]>[number];
type After = "nothing" | "button" | "redirect";

// An ending's settings (builder refresh): its words, a cover picture, then one of a
// button, a redirect (Starter) or nothing, plus confetti and share buttons. The title and
// text can also be edited in place in the preview.
export function EndingSettings({
  draft,
  ending: e,
  edit,
  plan,
}: {
  draft: FormDefinition;
  ending: Ending;
  edit: Edit;
  plan: PlanKey;
}) {
  // Patches the ending as it is in the latest draft, so quick edits never undo each other.
  const update = (patch: Partial<Ending>) =>
    edit((d) => {
      const now = d.endings?.find((x) => x.id === e.id);
      if (!now) return d;
      const next = { ...now, ...patch };
      for (const k of Object.keys(patch) as (keyof Ending)[])
        if (patch[k] === undefined) delete next[k];
      return replaceEnding(d, next);
    });
  const index = (draft.endings ?? []).findIndex((x) => x.id === e.id);
  const after: After = e.redirect !== undefined ? "redirect" : e.button ? "button" : "nothing";
  const canRedirect = hasFeature(plan, "redirect");

  return (
    <div className="grid gap-4">
      <h2 className="text-sm font-semibold">
        Ending {index + 1}
        {index === 0 ? " · default" : ""}
      </h2>
      <Group title="Content">
        <TextField
          label="Title"
          value={e.title}
          maxLength={L.labelChars}
          onChange={(title) => update({ title })}
        />
        <TextField
          label="Text"
          value={e.body ?? ""}
          placeholder="Optional"
          multiline
          maxLength={L.helpChars}
          onChange={(v) => update({ body: v === "" ? undefined : v })}
          hint="Show a score with {{v:id}} or an answer with {{q:id}}."
        />
        <CoverSlot
          label="Cover picture"
          imageId={e.imageId}
          onChange={(imageId) => update({ imageId })}
        />
      </Group>
      <Group title="After the ending">
        <SelectField
          label="Then"
          value={after}
          onChange={(v) => {
            const to = v as After;
            if (to === "nothing") update({ button: undefined, redirect: undefined });
            if (to === "button")
              update({
                redirect: undefined,
                button: e.button ?? { label: "Visit our site", url: "https://" },
              });
            if (to === "redirect")
              update({ button: undefined, redirect: e.redirect ?? "https://" });
          }}
        >
          <option value="nothing">Nothing more</option>
          <option value="button">Show a button</option>
          <option value="redirect" disabled={!canRedirect && after !== "redirect"}>
            Go to another page{canRedirect ? "" : " (Starter)"}
          </option>
        </SelectField>
        {e.button ? (
          <>
            <TextField
              label="Button label"
              value={e.button.label}
              maxLength={L.buttonChars}
              onChange={(label) => update({ button: { url: e.button?.url ?? "", label } })}
            />
            <TextField
              label="Button link"
              value={e.button.url}
              maxLength={L.urlChars}
              onChange={(url) => update({ button: { label: e.button?.label ?? "", url } })}
              hint="A full address, starting with https://."
            />
          </>
        ) : null}
        {e.redirect !== undefined ? (
          <>
            <TextField
              label="Address"
              value={e.redirect}
              maxLength={L.urlChars}
              onChange={(redirect) => update({ redirect })}
              hint="Visitors go there a moment after the ending shows."
            />
            {canRedirect ? null : (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <PlanBadge feature="redirect" /> Publishing a redirect needs this plan.
              </p>
            )}
          </>
        ) : null}
      </Group>
      <Group title="Extras">
        <SwitchField
          label="Confetti"
          checked={e.confetti === true}
          onChange={(c) => update({ confetti: c || undefined })}
          hint="Not shown to visitors who ask for less motion."
        />
        <SwitchField
          label="Share buttons"
          checked={e.share === true}
          onChange={(c) => update({ share: c || undefined })}
          hint="Links to share the form on X, LinkedIn and Facebook."
        />
      </Group>
      {index === 0 ? (
        <p className="text-xs text-muted-foreground">
          Visitors see this ending unless a rule picks another. Use ⋯ in the list to make another
          ending the default.
        </p>
      ) : null}
    </div>
  );
}
