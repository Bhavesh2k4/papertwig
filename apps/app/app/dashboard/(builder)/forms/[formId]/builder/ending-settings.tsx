"use client";

import type { FormDefinition } from "@papertwig/core";
import { moveEnding, replaceEnding } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { Input } from "@papertwig/ui/components/input";
import { cn } from "@papertwig/ui/lib/utils";
import type { Edit } from "./builder";
import { Group, PlanTag, panelLabel, Split, SwitchField } from "./controls";
import { CoverDrop } from "./picture-slot";

type Ending = NonNullable<FormDefinition["endings"]>[number];
type After = "nothing" | "button" | "redirect";

const AFTER: [After, string][] = [
  ["nothing", "None"],
  ["button", "Button"],
  ["redirect", "Redirect"],
];
const box = "h-9 rounded-lg border-input/50 px-2.5 text-[0.8125rem] md:text-[0.8125rem]";

// An ending's panel (owner's builder mockups): what happens after it (nothing, a button or
// a redirect, Starter), confetti and share buttons, a cover picture, and whether it is the
// default. The title and text are edited in the preview.
export function EndingSettings({
  draft,
  ending: e,
  edit,
  plan,
  columns = false,
}: {
  draft: FormDefinition;
  ending: Ending;
  edit: Edit;
  plan: PlanKey;
  columns?: boolean;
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
  const endings = draft.endings ?? [];
  const index = endings.findIndex((x) => x.id === e.id);
  const after: After = e.redirect !== undefined ? "redirect" : e.button ? "button" : "nothing";
  const canRedirect = hasFeature(plan, "redirect");

  const choose = (to: After) => {
    if (to === "nothing") update({ button: undefined, redirect: undefined });
    if (to === "button")
      update({
        redirect: undefined,
        button: e.button ?? { label: "Visit our site", url: "https://" },
      });
    if (to === "redirect") update({ button: undefined, redirect: e.redirect ?? "https://" });
  };

  const afterIt = (
    <div className="grid gap-3 px-4 pt-1 pb-4">
      <fieldset className="m-0 grid gap-2 border-0 p-0">
        <legend className={cn("mb-2", panelLabel)}>After submitting</legend>
        <div className="flex gap-0.5 rounded-[9px] border border-border bg-card p-[3px]">
          {AFTER.map(([value, label]) => {
            const locked = value === "redirect" && !canRedirect && after !== "redirect";
            return (
              <button
                key={value}
                type="button"
                aria-pressed={after === value}
                disabled={locked}
                onClick={() => choose(value)}
                className={cn(
                  "inline-flex h-[26px] flex-1 items-center justify-center gap-1.5 rounded-md text-xs font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-55",
                  after === value && "bg-muted font-semibold text-foreground",
                )}
              >
                {label}
                {value === "redirect" && !canRedirect ? <PlanTag feature="redirect" /> : null}
              </button>
            );
          })}
        </div>
      </fieldset>
      {e.button ? (
        <div className="grid gap-2">
          <Input
            aria-label="Button text"
            value={e.button.label}
            maxLength={L.buttonChars}
            aria-invalid={e.button.label.trim() === "" || undefined}
            className={box}
            onChange={(v) =>
              update({ button: { url: e.button?.url ?? "", label: v.target.value } })
            }
          />
          <Input
            aria-label="Button link"
            value={e.button.url}
            maxLength={L.urlChars}
            placeholder="https://"
            className={box}
            onChange={(v) =>
              update({ button: { label: e.button?.label ?? "", url: v.target.value } })
            }
          />
        </div>
      ) : null}
      {e.redirect !== undefined ? (
        <div className="grid gap-2">
          <Input
            aria-label="Redirect address"
            aria-describedby={`${e.id}-redirect-hint`}
            value={e.redirect}
            maxLength={L.urlChars}
            placeholder="https://"
            className={box}
            onChange={(v) => update({ redirect: v.target.value })}
          />
          <p id={`${e.id}-redirect-hint`} className="text-xs text-subtle-foreground">
            Visitors go there a moment after this ending shows.
            {canRedirect ? "" : " Publishing a redirect needs the Starter plan."}
          </p>
        </div>
      ) : null}
    </div>
  );
  const toggles = (
    <Group>
      <SwitchField
        label="Confetti"
        checked={e.confetti === true}
        onChange={(c) => update({ confetti: c || undefined })}
      />
      <SwitchField
        label="Share buttons"
        checked={e.share === true}
        onChange={(c) => update({ share: c || undefined })}
        hint="Lets people share your form on X, LinkedIn and Facebook."
      />
      <SwitchField
        label="Hide “Made with papertwig”"
        tag={<PlanTag />}
        checked={false}
        disabled
        onChange={() => {}}
        hint="Paid plans can hide it once billing arrives."
      />
    </Group>
  );
  const cover = (
    <Group title="Cover image">
      <CoverDrop
        label="Cover image"
        imageId={e.imageId}
        onChange={(imageId) => update({ imageId })}
      />
    </Group>
  );
  const isDefault = (
    <Group title="Show this ending">
      <SwitchField
        label="When no rule picks another"
        checked={index === 0}
        disabled={index === 0 && endings.length < 2}
        onChange={(on) => edit((d) => (on ? moveEnding(d, index, 0) : moveEnding(d, 0, 1)))}
        hint="The default ending. Only one ending is the default; rules in the Logic tab pick the others."
      />
    </Group>
  );

  return columns ? (
    <Split
      left={
        <>
          {afterIt}
          {toggles}
        </>
      }
      right={
        <>
          {cover}
          {isDefault}
        </>
      }
    />
  ) : (
    <div>
      {afterIt}
      {toggles}
      {cover}
      {isDefault}
    </div>
  );
}
