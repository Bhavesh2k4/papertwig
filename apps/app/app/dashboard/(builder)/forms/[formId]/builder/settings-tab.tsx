"use client";

import type { FormDefinition } from "@papertwig/core";
import type { FormKind } from "@papertwig/core/form-templates";
import type { PlanKey } from "@papertwig/core/plans";
import { cn } from "@papertwig/ui/lib/utils";
import { useState } from "react";
import type { Edit } from "./builder";
import { AccessSettings } from "./settings-access";
import { EmailSettings } from "./settings-emails";
import { FieldSettings } from "./settings-fields";
import { GeneralSettings } from "./settings-general";
import { PreviewSettings } from "./settings-preview";
import { type FormWebhooks, WebhookSettings } from "./settings-webhooks";
import type { EmailPeople } from "./thank-you-email";

const SECTIONS = [
  { key: "general", label: "General" },
  { key: "emails", label: "Emails" },
  { key: "access", label: "Access" },
  { key: "fields", label: "Hidden fields & variables" },
  { key: "preview", label: "Link preview" },
  { key: "webhooks", label: "Webhooks" },
] as const;
type Section = (typeof SECTIONS)[number]["key"];

// The Settings tab: a full-height list of sections on the left, cut like the project's tabs
// (Phase 10; owner's pick, 2026-12-25), and a scrolling row on phones. One shows at a time.
export function SettingsTab(props: {
  formId: string;
  name: string;
  onRename: (name: string) => void;
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
  kind: FormKind;
  hasPassword: boolean;
  /** The form's public address. */
  url: string;
  webhooks: FormWebhooks;
  people: EmailPeople;
  /** Opens the Logic tab. */
  onLogic: () => void;
}) {
  const [section, setSection] = useState<Section>("general");
  const { draft, edit } = props;
  const label = SECTIONS.find((s) => s.key === section)?.label ?? "";
  return (
    <div data-tool="forms" className="flex h-full min-h-0 max-md:flex-col">
      <nav
        aria-label="Settings"
        className="flex shrink-0 border-border max-md:overflow-x-auto max-md:border-b md:w-[216px] md:flex-col md:border-r"
      >
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSection(s.key)}
            aria-current={s.key === section ? "true" : undefined}
            className={cn(
              "h-11 shrink-0 border-border px-4 text-left text-[0.8125rem] whitespace-nowrap text-muted-foreground outline-none hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:border-r md:border-b md:px-5",
              // The open one covers the line beside it.
              s.key === section &&
                "bg-card font-semibold text-foreground md:shadow-[1px_0_0_var(--card)]",
            )}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <div className="@container min-w-0 flex-1 overflow-y-auto">
        <section
          aria-label={label}
          className={cn(
            "grid grid-cols-[minmax(0,1fr)] content-start gap-7 px-10 pt-7 pb-16 max-md:px-4 max-md:pt-5",
            section === "general"
              ? "mx-auto max-w-[1100px]"
              : section === "emails" || section === "access" || section === "fields"
                ? "max-w-[1040px]"
                : "max-w-[820px]",
          )}
        >
          {section === "general" ? (
            <GeneralSettings
              name={props.name}
              onRename={props.onRename}
              draft={draft}
              edit={edit}
              plan={props.plan}
            />
          ) : section === "emails" ? (
            <EmailSettings
              draft={draft}
              edit={edit}
              plan={props.plan}
              kind={props.kind}
              name={props.name}
              people={props.people}
            />
          ) : section === "access" ? (
            <AccessSettings
              formId={props.formId}
              draft={draft}
              edit={edit}
              hasPassword={props.hasPassword}
            />
          ) : section === "fields" ? (
            <FieldSettings draft={draft} edit={edit} url={props.url} onLogic={props.onLogic} />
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
          <p
            className={cn(
              "-mt-3 text-xs text-subtle-foreground",
              section === "general" && "@5xl:text-center",
            )}
          >
            {section === "access"
              ? "These take effect when you publish. The password works as soon as you save it."
              : section === "webhooks"
                ? "Changes apply at once, to new responses."
                : section === "general"
                  ? "Visitors see these changes after you publish."
                  : "These take effect when you publish."}
          </p>
        </section>
      </div>
    </div>
  );
}
