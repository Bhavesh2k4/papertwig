"use client";

import { FORM_LIMITS } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useId, useState } from "react";
import { setPasswordAction } from "../actions";
import { Group } from "./controls";
import { PlanBadge } from "./plan-badge";

const PASSWORD_MIN = FORM_LIMITS.passwordMinChars;
const PASSWORD_MAX = FORM_LIMITS.passwordMaxChars;

// A form's password (Starter and up). Saved at once on the server, as a hash; it is never
// shown again, so "Change" asks for a new one. Removing it works on every plan.
export function PasswordSetting({
  formId,
  plan,
  initial,
}: {
  formId: string;
  plan: PlanKey;
  initial: boolean;
}) {
  const [on, setOn] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const allowed = hasFeature(plan, "password");
  const id = useId();

  const save = async (password: string | null) => {
    setBusy(true);
    setNote(null);
    const result = await setPasswordAction({ id: formId, password }).catch(() => null);
    setBusy(false);
    if (!result) return setNote({ bad: true, text: "Could not save. Try again." });
    if (!result.ok) return setNote({ bad: true, text: result.message });
    setOn(result.hasPassword);
    setEditing(false);
    setValue("");
    setNote({ bad: false, text: result.hasPassword ? "Password saved." : "Password removed." });
  };

  return (
    <Group title="Password" action={allowed ? undefined : <PlanBadge feature="password" />}>
      <p className="text-sm text-muted-foreground">
        {on
          ? "Visitors type the password before they see the questions. Applies at once."
          : "Ask visitors for a password before they see the questions."}
      </p>
      {editing || (!on && allowed) ? (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save(value);
          }}
        >
          <Label htmlFor={id}>{on ? "New password" : "Password"}</Label>
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            value={value}
            minLength={PASSWORD_MIN}
            maxLength={PASSWORD_MAX}
            onChange={(e) => setValue(e.target.value)}
            aria-describedby={`${id}-hint`}
          />
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {PASSWORD_MIN} to {PASSWORD_MAX} characters. Share it with the people who should answer.
          </p>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy || value.length < PASSWORD_MIN}>
              {busy ? "Saving…" : "Save password"}
            </Button>
            {editing ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      ) : on ? (
        <div className="flex gap-2">
          {allowed ? (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)} disabled={busy}>
              Change
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => void save(null)} disabled={busy}>
            Remove password
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Upgrade to add a password.</p>
      )}
      <p
        role="status"
        className={
          note ? `text-sm ${note.bad ? "text-destructive" : "text-muted-foreground"}` : "sr-only"
        }
      >
        {note?.text ?? ""}
      </p>
    </Group>
  );
}
