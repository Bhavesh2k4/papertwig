"use client";

import type { FormDefinition } from "@papertwig/core";
import type { PlanKey } from "@papertwig/core/plans";
import { cn } from "@papertwig/ui/lib/utils";
import { useState } from "react";
import type { Edit } from "./builder";
import { Group } from "./controls";
import { SoonBadge } from "./plan-badge";
import { AccessSettings } from "./settings-access";
import { DisplaySettings } from "./settings-display";
import { FieldSettings } from "./settings-fields";
import { GeneralSettings } from "./settings-general";
import { PreviewSettings } from "./settings-preview";

const SECTIONS = [
  { key: "general", label: "General" },
  { key: "display", label: "Display" },
  { key: "access", label: "Access" },
  { key: "emails", label: "Emails" },
  { key: "fields", label: "Hidden fields & variables" },
  { key: "preview", label: "Link preview" },
] as const;
type Section = (typeof SECTIONS)[number]["key"];

// The Settings tab (builder refresh): a list of sections on the left, one shown at a time.
export function SettingsTab(props: {
  formId: string;
  name: string;
  onRename: (name: string) => void;
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
  hasPassword: boolean;
}) {
  const [section, setSection] = useState<Section>("general");
  const { draft, edit } = props;
  const label = SECTIONS.find((s) => s.key === section)?.label ?? "";
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 p-4 md:grid-cols-[13rem_minmax(0,1fr)] md:p-8">
      <nav aria-label="Settings" className="flex gap-1 overflow-x-auto md:grid md:content-start">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSection(s.key)}
            aria-current={s.key === section ? "true" : undefined}
            className={cn(
              "shrink-0 rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring",
              s.key === section && "bg-muted font-semibold text-foreground",
            )}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <section aria-label={label} className="grid max-w-2xl content-start gap-4">
        <h2 className="font-display text-lg font-bold">{label}</h2>
        {section === "general" ? (
          <GeneralSettings name={props.name} onRename={props.onRename} draft={draft} edit={edit} />
        ) : section === "display" ? (
          <DisplaySettings draft={draft} edit={edit} />
        ) : section === "access" ? (
          <AccessSettings
            formId={props.formId}
            draft={draft}
            edit={edit}
            plan={props.plan}
            hasPassword={props.hasPassword}
          />
        ) : section === "emails" ? (
          <Group title="Emails" action={<SoonBadge />}>
            <p className="text-sm text-muted-foreground">
              An email to you for each response, and a thank-you email to the person who answered,
              arrive with email sending.
            </p>
          </Group>
        ) : section === "fields" ? (
          <FieldSettings draft={draft} edit={edit} />
        ) : (
          <PreviewSettings name={props.name} draft={draft} edit={edit} plan={props.plan} />
        )}
        {section !== "emails" && section !== "general" ? (
          <p className="text-xs text-muted-foreground">
            {section === "access"
              ? "Response settings take effect when you publish; the password applies at once."
              : "These take effect when you publish."}
          </p>
        ) : null}
      </section>
    </div>
  );
}
