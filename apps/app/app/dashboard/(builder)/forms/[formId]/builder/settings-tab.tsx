"use client";

import type { FormDefinition } from "@papertwig/core";
import type { PlanKey } from "@papertwig/core/plans";
import { cn } from "@papertwig/ui/lib/utils";
import { useState } from "react";
import type { Edit } from "./builder";
import { PlanTag, SettingsCard, SwitchField } from "./controls";
import { SoonBadge } from "./plan-badge";
import { AccessSettings } from "./settings-access";
import { DisplaySettings } from "./settings-display";
import { FieldSettings } from "./settings-fields";
import { GeneralSettings } from "./settings-general";
import { PreviewSettings } from "./settings-preview";
import { type FormWebhooks, WebhookSettings } from "./settings-webhooks";

const SECTIONS = [
  { key: "general", label: "General" },
  { key: "emails", label: "Emails" },
  { key: "access", label: "Access" },
  { key: "fields", label: "Hidden fields & variables" },
  { key: "preview", label: "Link preview" },
  { key: "webhooks", label: "Webhooks" },
] as const;
type Section = (typeof SECTIONS)[number]["key"];

// The Settings tab (owner's builder mockups): a full-height list of sections on the left,
// one shown at a time on the right in white cards of rows, up to 820px wide.
export function SettingsTab(props: {
  formId: string;
  name: string;
  onRename: (name: string) => void;
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
  hasPassword: boolean;
  /** The form's public address. */
  url: string;
  webhooks: FormWebhooks;
}) {
  const [section, setSection] = useState<Section>("general");
  const { draft, edit } = props;
  const label = SECTIONS.find((s) => s.key === section)?.label ?? "";
  return (
    <div className="flex h-full min-h-0 max-md:flex-col">
      <nav
        aria-label="Settings"
        className="flex w-[248px] shrink-0 flex-col gap-0.5 border-r border-border bg-sidebar px-3 py-5 max-md:w-full max-md:flex-row max-md:overflow-x-auto max-md:border-r-0 max-md:border-b max-md:py-2.5"
      >
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSection(s.key)}
            aria-current={s.key === section ? "true" : undefined}
            className={cn(
              "flex h-9 shrink-0 items-center rounded-lg px-2.5 text-left text-[0.8125rem] text-foreground/85 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring max-md:h-11",
              s.key === section && "bg-card font-semibold text-foreground ring-1 ring-border",
            )}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <section
          aria-label={label}
          className="grid max-w-[820px] content-start gap-7 px-10 pt-7 pb-16 max-md:px-4 max-md:pt-5"
        >
          {section === "general" ? (
            <>
              <GeneralSettings
                name={props.name}
                onRename={props.onRename}
                draft={draft}
                edit={edit}
              />
              <DisplaySettings draft={draft} edit={edit} plan={props.plan} />
            </>
          ) : section === "emails" ? (
            <SettingsCard title="Emails" action={<SoonBadge />}>
              <SwitchField
                label="Email me on every response"
                checked={false}
                disabled
                onChange={() => {}}
                hint="Arrives with email sending."
              />
              <SwitchField
                label="Thank-you email to the responder"
                tag={<PlanTag />}
                checked={false}
                disabled
                onChange={() => {}}
                hint="Arrives with email sending."
              />
            </SettingsCard>
          ) : section === "access" ? (
            <AccessSettings
              formId={props.formId}
              draft={draft}
              edit={edit}
              plan={props.plan}
              hasPassword={props.hasPassword}
            />
          ) : section === "fields" ? (
            <FieldSettings draft={draft} edit={edit} url={props.url} />
          ) : section === "webhooks" ? (
            <WebhookSettings formId={props.formId} webhooks={props.webhooks} />
          ) : (
            <PreviewSettings
              name={props.name}
              draft={draft}
              edit={edit}
              plan={props.plan}
              url={props.url}
            />
          )}
          {section === "emails" ? null : (
            <p className="-mt-3 text-xs text-subtle-foreground">
              {section === "access"
                ? "Response settings take effect when you publish; the password applies at once."
                : section === "webhooks"
                  ? "Changes apply at once, to new responses."
                  : section === "general"
                    ? "Layout and display take effect when you publish."
                    : "These take effect when you publish."}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
