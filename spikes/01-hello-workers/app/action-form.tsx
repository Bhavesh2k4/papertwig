"use client";

import { useActionState } from "react";
import { echo, type EchoResult } from "./actions";

export function ActionForm() {
  const [result, formAction, pending] = useActionState<EchoResult, FormData>(echo, null);

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <label htmlFor="text">Text to echo</label>
      <input id="text" name="text" className="border px-2 py-1" />
      <button type="submit" disabled={pending} className="border px-2 py-1">
        {pending ? "Sending…" : "Send"}
      </button>
      <p data-testid="action-result" aria-live="polite">
        {result === null ? "" : result.ok ? `Echo: ${result.echo} (${result.at})` : `Error: ${result.error}`}
      </p>
    </form>
  );
}
