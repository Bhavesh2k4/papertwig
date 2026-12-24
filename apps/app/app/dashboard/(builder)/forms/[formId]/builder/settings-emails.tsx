"use client";

import { type FormDefinition, ThankYouMessage } from "@papertwig/core";
import { settingsOf, thankYouQuestion } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import type { FormKind } from "@papertwig/core/form-templates";
import { hasFeature, PLANS, type PlanKey } from "@papertwig/core/plans";
import { count } from "@/lib/plan-compare.ts";
import type { Edit } from "./builder";
import { PlanTag, SelectField, SettingsCard, SwitchField, TextField } from "./controls";

type ThankYou = ReturnType<typeof settingsOf>["thankYou"];

// Settings › Emails (Phase 6 slice 4b): an email to the owners on every response, and a
// thank-you to the address the responder typed in an Email question. Both are on paid plans;
// what is set stays after a downgrade, unused. Both stop past 100 responses to the form in an
// hour, and the owners' past the plan's responses for the month. Waitlists send their own
// confirmation, so they have no thank-you. Takes effect when the form is published.
export function EmailSettings({
  draft,
  edit,
  plan,
  kind,
}: {
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
  kind: FormKind;
}) {
  const s = settingsOf(draft);
  const alertOn = hasFeature(plan, "responseAlert");
  const thanksOn = hasFeature(plan, "thankYouEmail");
  const setThanks = (patch: Partial<ThankYou>) =>
    edit((d) => {
      const next = { ...settingsOf(d).thankYou, ...patch };
      const kept = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined));
      return setSettings(d, { thankYou: Object.keys(kept).length > 0 ? kept : undefined });
    });
  return (
    <SettingsCard title="Emails">
      <SwitchField
        label="Email me on every response"
        tag={alertOn ? undefined : <PlanTag feature="responseAlert" />}
        checked={alertOn && s.notify}
        disabled={!alertOn}
        onChange={(on) => edit((d) => setSettings(d, { notify: on || undefined }))}
        hint={
          alertOn
            ? `Each owner gets an email with a link to the response, up to ${count(PLANS[plan].limits.responses)} responses a month.`
            : "Upgrade to get an email for each response. The daily summary comes on every plan."
        }
      />
      {kind === "waitlist" ? (
        <p className="flex items-center text-[0.8125rem] text-muted-foreground">
          Waitlists send their own confirmation email, so there is no thank-you email.
        </p>
      ) : (
        <ThankYouSettings draft={draft} on={thanksOn} set={setThanks} />
      )}
    </SettingsCard>
  );
}

function ThankYouSettings({
  draft,
  on,
  set,
}: {
  draft: FormDefinition;
  on: boolean;
  set: (patch: Partial<ThankYou>) => void;
}) {
  const t = settingsOf(draft).thankYou;
  const emails = draft.questions.filter((q) => q.type === "email");
  const target = thankYouQuestion(draft);
  const message = t.message ?? "";
  const parsed = ThankYouMessage.safeParse(message);
  const lost = t.on && emails.length > 0 && target === null;
  return (
    <>
      <SwitchField
        label="Thank-you email to the responder"
        tag={on ? undefined : <PlanTag feature="thankYouEmail" />}
        checked={on && t.on === true}
        disabled={!on || (emails.length === 0 && !t.on)}
        onChange={(checked) => set({ on: checked || undefined })}
        hint={
          !on
            ? "Upgrade to thank people by email. Sent to the answer of an Email question."
            : emails.length === 0
              ? "Add an Email question first: the email goes to its answer."
              : "Sent to the address they typed, at most once a day per address."
        }
      />
      {on && t.on ? (
        <>
          {emails.length > 1 || lost ? (
            <div className="grid content-center gap-1.5">
              <SelectField
                label="Send to"
                value={target ?? ""}
                onChange={(id) => set({ questionId: id || undefined })}
                hint="The Email question whose answer gets the thank-you."
              >
                <option value="">Choose a question</option>
                {emails.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label.trim() || "Untitled question"}
                  </option>
                ))}
              </SelectField>
              {target === null ? (
                <p className="text-xs font-medium text-destructive">
                  {lost && t.questionId
                    ? "The question it went to is gone or is no longer an Email question. Choose another, or none is sent."
                    : "Choose which Email question to send to, or none is sent."}
                </p>
              ) : null}
            </div>
          ) : emails[0] ? (
            <p className="flex items-center justify-between gap-3 text-[0.8125rem]">
              <span className="text-sm">Send to</span>
              <span className="truncate text-muted-foreground">
                {emails[0].label.trim() || "Untitled question"}
              </span>
            </p>
          ) : (
            <p className="flex items-center text-xs font-medium text-destructive">
              The form has no Email question now, so none is sent. Add one to send it again.
            </p>
          )}
          <div className="grid gap-1 py-3!">
            <TextField
              label="Message"
              multiline
              value={message}
              maxLength={L.thankYouChars}
              placeholder="We read every response. Thanks for taking the time."
              onChange={(v) => set({ message: v === "" ? undefined : v })}
              hint="Plain text under the heading “Thanks for your response to” the form’s name. No web addresses: this email has no links."
              error={parsed.success ? undefined : parsed.error.issues[0]?.message}
            />
            <p className="text-right text-xs text-subtle-foreground">
              {message.length} / {L.thankYouChars}
            </p>
          </div>
        </>
      ) : null}
    </>
  );
}
