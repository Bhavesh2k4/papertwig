"use client";

import { FORM_LIMITS } from "@papertwig/core/form-rules";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useId, useState } from "react";
import { setPasswordAction } from "../actions";
import { HelpTip, PlanTag } from "./controls";

const PASSWORD_MIN = FORM_LIMITS.passwordMinChars;
const PASSWORD_MAX = FORM_LIMITS.passwordMaxChars;

// A form's password (Starter and up), a row of the Access card. Saved at once on the server, as a hash; it is never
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
  const [open, setOpen] = useState(false);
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
    setOpen(false);
    setValue("");
    setNote({ bad: false, text: result.hasPassword ? "Password saved." : "Password removed." });
  };

  const adding = editing || (!on && allowed && open);
  return (
    <div className="grid gap-3">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-sm">
          Password
          <PlanTag feature="password" />
          <HelpTip label="Password">
            Visitors type it before they see the questions. Applies at once, not on publish.
          </HelpTip>
        </span>
        {!allowed && !on ? (
          <span className="text-xs text-subtle-foreground">Upgrade to add a password.</span>
        ) : adding ? null : on ? (
          <span className="flex gap-2">
            {allowed ? (
              <Button
                variant="outline"
                size="sm"
                className="h-[30px]"
                onClick={() => setEditing(true)}
                disabled={busy}
              >
                Change
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="h-[30px]"
              onClick={() => void save(null)}
              disabled={busy}
            >
              Remove password
            </Button>
          </span>
        ) : (
          <Button variant="outline" size="sm" className="h-[30px]" onClick={() => setOpen(true)}>
            Add password
          </Button>
        )}
      </div>
      {adding ? (
        <form
          className="grid gap-2 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save(value);
          }}
        >
          <Label htmlFor={id} className="text-[0.8125rem]">
            {on ? "New password" : "Password"}
          </Label>
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            value={value}
            minLength={PASSWORD_MIN}
            maxLength={PASSWORD_MAX}
            onChange={(e) => setValue(e.target.value)}
            aria-describedby={`${id}-hint`}
            className="h-9 max-w-[300px] text-[0.8125rem] md:text-[0.8125rem]"
          />
          <p id={`${id}-hint`} className="text-xs text-subtle-foreground">
            {PASSWORD_MIN} to {PASSWORD_MAX} characters. Share it with the people who should answer.
          </p>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy || value.length < PASSWORD_MIN}>
              {busy ? "Saving…" : "Save password"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditing(false);
                setOpen(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <p
        role="status"
        className={
          note
            ? `-mt-2 text-xs ${note.bad ? "text-destructive" : "text-subtle-foreground"}`
            : "sr-only"
        }
      >
        {note?.text ?? ""}
      </p>
    </div>
  );
}
