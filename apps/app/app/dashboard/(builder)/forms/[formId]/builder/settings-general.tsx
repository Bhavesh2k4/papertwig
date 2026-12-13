"use client";

import { type FormDefinition, type Layout, PrivacyAddress } from "@papertwig/core";
import {
  addSection,
  deleteSection,
  replaceSection,
  setLayout,
  setSettings,
} from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { NAME_MAX } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";
import type { Edit } from "./builder";
import { SettingsCard, TextField } from "./controls";

const LAYOUTS: [Layout, string][] = [
  ["steps", "One question at a time"],
  ["single", "All on one page"],
  ["sections", "Pages"],
];

// Settings › General: the form's name, its layout, the privacy notice link and, for
// sections, the pages.
export function GeneralSettings({
  name,
  onRename,
  draft,
  edit,
}: {
  name: string;
  onRename: (name: string) => void;
  draft: FormDefinition;
  edit: Edit;
}) {
  const sections = draft.sections ?? [];
  const layoutId = useId();
  const privacy = draft.settings?.privacyUrl ?? "";
  const privacyProblem =
    privacy === "" ? undefined : PrivacyAddress.safeParse(privacy).error?.issues[0]?.message;
  return (
    <>
      <SettingsCard title="General">
        <TextField
          inline="wide"
          label="Form name"
          value={name}
          maxLength={NAME_MAX}
          onChange={onRename}
          hint="Only you see this."
        />
        <div className="flex items-center justify-between gap-6">
          <span id={layoutId} className="text-sm">
            Layout
          </span>
          <fieldset
            aria-labelledby={layoutId}
            className="m-0 flex flex-wrap gap-0.5 rounded-[9px] border border-border bg-card p-[3px]"
          >
            {LAYOUTS.map(([l, text]) => (
              <button
                key={l}
                type="button"
                aria-pressed={draft.layout === l}
                onClick={() => edit((d) => setLayout(d, l))}
                className={cn(
                  "h-[26px] rounded-md px-2.5 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                  draft.layout === l && "bg-muted font-semibold text-foreground",
                )}
              >
                {text}
              </button>
            ))}
          </fieldset>
        </div>
        <TextField
          inline="wide"
          label="Privacy notice link"
          value={privacy}
          placeholder="https://"
          maxLength={L.urlChars}
          error={privacyProblem}
          onChange={(v) =>
            edit((d) => setSettings(d, { privacyUrl: v.trim() === "" ? undefined : v.trim() }))
          }
          hint="Shown as a Privacy notice link at the foot of your form. Point it at your own notice."
        />
      </SettingsCard>

      {draft.layout === "sections" ? (
        <SettingsCard
          title="Pages"
          action={
            <Button
              size="sm"
              variant="outline"
              className="h-[30px] bg-card px-2.5 text-[0.8125rem]"
              disabled={sections.length >= L.sections}
              onClick={() => edit(addSection)}
            >
              <PlusIcon aria-hidden /> Add page
            </Button>
          }
        >
          {sections.map((s, k) => (
            <div key={s.id} className="grid gap-2 py-4!">
              <TextField
                label={`Page ${k + 1} title`}
                value={s.title}
                maxLength={L.labelChars}
                onChange={(title) => edit((d) => replaceSection(d, { ...s, title }))}
              />
              <TextField
                label={`Page ${k + 1} description`}
                value={s.description ?? ""}
                placeholder="Optional"
                multiline
                maxLength={L.helpChars}
                onChange={(v) =>
                  edit((d) => replaceSection(d, { ...s, description: v === "" ? undefined : v }))
                }
              />
              <Button
                variant="ghost"
                size="xs"
                className="justify-self-start text-muted-foreground"
                disabled={sections.length <= 1}
                onClick={() => edit((d) => deleteSection(d, s.id))}
              >
                <Trash2Icon aria-hidden /> Delete page {k + 1}
              </Button>
            </div>
          ))}
        </SettingsCard>
      ) : null}
    </>
  );
}
