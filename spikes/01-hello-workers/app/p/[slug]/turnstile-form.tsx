"use client";

import { useActionState, useEffect, useRef } from "react";
import { type CheckResult, checkHuman } from "./actions";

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
export function TurnstileForm({ siteKey }: { siteKey: string }) {
  const [result, formAction, pending] = useActionState<CheckResult, FormData>(checkHuman, null);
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

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <div ref={box} />
      <button type="submit" disabled={pending} className="border px-2 py-1">
        {pending ? "Checking…" : "Check"}
      </button>
      <p data-testid="turnstile-result" aria-live="polite">
        {result === null ? "" : result.ok ? "Verified." : `Error: ${result.error}`}
      </p>
    </form>
  );
}
