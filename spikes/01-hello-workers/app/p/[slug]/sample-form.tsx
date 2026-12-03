"use client";

import { useActionState, useEffect, useRef } from "react";
import type { SubmitResult } from "@/lib/submission.ts";
import { TOPICS } from "@/lib/topics.ts";
import { submitSample } from "./actions";

type Turnstile = {
  render: (el: HTMLElement, opts: { sitekey: string }) => string | undefined;
  reset: (id?: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
    onTurnstileLoad?: () => void;
  }
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad";

// Explicit rendering: the widget is drawn after React has mounted the element, so
// hydration cannot wipe it (implicit rendering raced hydration when deployed). The widget
// adds a hidden `cf-turnstile-response` input inside the form. Phase 3 can use
// @marsidev/react-turnstile, which does the same.
export function SampleForm({ siteKey }: { siteKey: string }) {
  const [result, formAction, pending] = useActionState<SubmitResult, FormData>(submitSample, null);
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);

  useEffect(() => {
    const draw = () => {
      if (window.turnstile && box.current && widgetId.current === undefined) {
        widgetId.current = window.turnstile.render(box.current, { sitekey: siteKey });
      }
    };
    if (window.turnstile) {
      draw();
    } else {
      window.onTurnstileLoad = draw;
      if (!document.querySelector(`script[src="${SCRIPT_URL}"]`)) {
        const s = document.createElement("script");
        s.src = SCRIPT_URL;
        s.async = true;
        document.head.appendChild(s);
      }
    }
    return () => {
      if (widgetId.current !== undefined) window.turnstile?.remove(widgetId.current);
      widgetId.current = undefined;
    };
  }, [siteKey]);

  // A token works once; get a fresh one after every answer.
  useEffect(() => {
    if (result !== null && widgetId.current !== undefined) window.turnstile?.reset(widgetId.current);
  }, [result]);

  const field = "border px-2 py-1";
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        Email
        <input name="email" type="email" required maxLength={254} autoComplete="email" className={field} />
      </label>
      <label className="flex flex-col gap-1">
        Name
        <input name="name" required maxLength={100} autoComplete="name" className={field} />
      </label>
      <label className="flex flex-col gap-1">
        Topic
        <select name="topic" required className={field}>
          {TOPICS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Message
        <textarea name="message" maxLength={2000} rows={4} className={field} />
      </label>
      <div ref={box} />
      <button type="submit" disabled={pending} className="border px-2 py-1">
        {pending ? "Sending…" : "Send"}
      </button>
      <p data-testid="submit-result" aria-live="polite">
        {result === null ? "" : result.ok ? "Thanks, received." : `Error: ${result.error}`}
      </p>
    </form>
  );
}
