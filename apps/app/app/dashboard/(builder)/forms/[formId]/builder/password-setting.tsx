"use client";

import { FORM_LIMITS } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { useId, useState } from "react";
import { setPasswordAction } from "../actions";
import { fieldLook, SettingRow } from "./setting-row";

const PASSWORD_MIN = FORM_LIMITS.passwordMinChars;
const PASSWORD_MAX = FORM_LIMITS.passwordMaxChars;

// A form's password, a row of Settings › Access. Saved at once on the server, as a hash; it is
// never shown again, so "Change" asks for a new one.
export function PasswordSetting({ formId, initial }: { formId: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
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

  const adding = editing || (!on && open);
  return (
    <SettingRow
      label="Password"
      control={
        adding ? null : on ? (
          <span className="flex gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-[30px] bg-card text-[0.8125rem]"
              onClick={() => setEditing(true)}
              disabled={busy}
            >
              Change
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-[30px] text-[0.8125rem]"
              onClick={() => void save(null)}
              disabled={busy}
            >
              Remove password
            </Button>
          </span>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="h-[30px] bg-card text-[0.8125rem]"
            onClick={() => setOpen(true)}
          >
            Add password
          </Button>
        )
      }
    >
      {adding ? (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save(value);
          }}
        >
          <label htmlFor={id} className="text-[0.8125rem] font-medium">
            {on ? "New password" : "Password"}
          </label>
          <input
            id={id}
            type="password"
            autoComplete="new-password"
            value={value}
            minLength={PASSWORD_MIN}
            maxLength={PASSWORD_MAX}
            onChange={(e) => setValue(e.target.value)}
            aria-describedby={`${id}-hint`}
            className={cn(fieldLook, "w-full max-w-[300px]")}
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
          note ? cn("text-xs", note.bad ? "text-destructive" : "text-subtle-foreground") : "sr-only"
        }
      >
        {note?.text ?? ""}
      </p>
    </SettingRow>
  );
}
