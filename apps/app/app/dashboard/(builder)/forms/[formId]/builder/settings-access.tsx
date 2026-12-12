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
import { Group, NumberField, SwitchField } from "./controls";
import { PasswordSetting } from "./password-setting";
import { SoonBadge } from "./plan-badge";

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
    <div className="grid gap-4">
      <Group title="Responses">
        <SwitchField
          label="Accept responses"
          checked={!s.closed}
          onChange={(on) => set({ closed: on ? undefined : true })}
          hint="Off shows visitors a closed message instead of the questions."
        />
        <div className="grid gap-2">
          <Label htmlFor={dateId}>Close on a date</Label>
          <Input
            id={dateId}
            type="datetime-local"
            value={s.closeAt ? toLocalInput(s.closeAt) : ""}
            aria-describedby={`${dateId}-hint`}
            onChange={(e) =>
              set({ closeAt: e.target.value ? new Date(e.target.value).toISOString() : undefined })
            }
          />
          <p id={`${dateId}-hint`} className="text-xs text-muted-foreground">
            In your time zone. Leave empty to keep it open.
          </p>
        </div>
        <NumberField
          label="Close after this many responses"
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
          hint="Remembered in the visitor's browser, so a private window can answer again."
        />
      </Group>
      <PasswordSetting formId={formId} plan={plan} initial={hasPassword} />
      <Group title="Verify email" action={<SoonBadge />}>
        <p className="text-sm text-muted-foreground">
          Asking visitors to confirm their email with a code arrives with email sending.
        </p>
      </Group>
    </div>
  );
}

/** `2026-12-20T10:00` in the browser's time zone, for a datetime-local input. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
