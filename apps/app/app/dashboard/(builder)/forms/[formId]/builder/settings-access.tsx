"use client";

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import type { PlanKey } from "@papertwig/core/plans";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useId } from "react";
import type { Edit } from "./builder";
import { HelpTip, NumberField, PlanTag, SettingsCard, SwitchField } from "./controls";
import { PasswordSetting } from "./password-setting";

// Settings › Access: who can answer and until when. These take effect when the form is
// published; the password applies at once (it is not part of the form's versions).
export function AccessSettings({
  formId,
  draft,
  edit,
  plan,
  hasPassword,
}: {
  formId: string;
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
  hasPassword: boolean;
}) {
  const s = settingsOf(draft);
  const set = (patch: Parameters<typeof setSettings>[1]) => edit((d) => setSettings(d, patch));
  const dateId = useId();
  return (
    <SettingsCard title="Access">
      <SwitchField
        label="Accept responses"
        checked={!s.closed}
        onChange={(on) => set({ closed: on ? undefined : true })}
        hint="Off shows visitors a closed message instead of the questions."
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5">
          <Label htmlFor={dateId} className="font-normal">
            Close on a date
          </Label>
          <HelpTip label="Close on a date">In your time zone. Leave empty to keep it open.</HelpTip>
        </span>
        <Input
          id={dateId}
          type="datetime-local"
          value={s.closeAt ? toLocalInput(s.closeAt) : ""}
          className="h-9 w-[220px] border-input/50 text-[0.8125rem] md:text-[0.8125rem]"
          onChange={(e) =>
            set({ closeAt: e.target.value ? new Date(e.target.value).toISOString() : undefined })
          }
        />
      </div>
      <NumberField
        label="Close after a number of responses"
        optional
        min={1}
        max={L.maxResponses}
        step={1}
        value={s.maxResponses}
        onChange={(n) => set({ maxResponses: n })}
        hint="Spam is not counted. Leave empty for no cap."
      />
      <SwitchField
        label="One response per person"
        checked={s.onePerPerson}
        onChange={(on) => set({ onePerPerson: on || undefined })}
        hint="Uses a browser cookie, so a private window can answer again."
      />
      <PasswordSetting formId={formId} plan={plan} initial={hasPassword} />
      <SwitchField
        label="Verify email"
        tag={<PlanTag />}
        checked={false}
        disabled
        onChange={() => {}}
        hint="Asks visitors to confirm their email with a code. Arrives with email sending."
      />
    </SettingsCard>
  );
}

/** `2026-12-20T10:00` in the browser's time zone, for a datetime-local input. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
