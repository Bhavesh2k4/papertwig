import { useState, useTransition } from "react";
import { type FormState, initialState } from "../../../../form-state";

type Action = (prev: FormState, data: FormData) => Promise<FormState>;

/** Sends one change to a Server Action without a form; `after` hears whether it was saved. */
export function useSave() {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  function save(action: Action, fields: Record<string, string>, after?: (ok: boolean) => void) {
    setError(undefined);
    start(async () => {
      const data = new FormData();
      for (const [name, value] of Object.entries(fields)) data.set(name, value);
      const result = await action(initialState, data).catch(() => null);
      const ok = result?.status === "done";
      if (!ok) {
        const field = Object.values(result?.fields ?? {}).find((message) => message);
        setError(field ?? result?.message ?? "Could not save. Try again.");
      }
      after?.(ok);
    });
  }
  return { save, pending, error };
}

export const PROBLEM = "text-sm text-destructive";
