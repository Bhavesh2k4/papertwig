"use client";

import { useEffect, useRef } from "react";

// Cloudflare Turnstile's widget (Phase 3 slice 7), drawn explicitly after React mounts its
// box: implicit rendering raced hydration in the Phase 0 spike (DECISIONS, Phase 0 slice
// 5). The script loads only on a form's last page. Its token goes to `onToken`; a token
// works once, so the parent calls the `reset` it is given after a failed send.
// Docs: https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/

type TurnstileApi = {
  render: (
    el: HTMLElement,
    opts: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string | undefined;
  reset: (id?: string) => void;
  remove: (id: string) => void;
};

type TurnstileWindow = Window & { turnstile?: TurnstileApi; onTurnstileLoad?: () => void };

const SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad";

export function Turnstile({
  siteKey,
  onToken,
  onReset,
}: {
  siteKey: string;
  onToken: (token: string | null) => void;
  /** Receives the function that asks the widget for a fresh token. */
  onReset: (reset: () => void) => void;
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const w = window as TurnstileWindow;
    let id: string | undefined;
    const draw = () => {
      if (!w.turnstile || !box.current || id !== undefined) return;
      id = w.turnstile.render(box.current, {
        sitekey: siteKey,
        callback: (token) => onToken(token),
        "expired-callback": () => onToken(null),
        "error-callback": () => onToken(null),
      });
      onReset(() => {
        onToken(null);
        if (id !== undefined) w.turnstile?.reset(id);
      });
    };
    if (w.turnstile) draw();
    else {
      w.onTurnstileLoad = draw;
      if (!document.querySelector(`script[src="${SCRIPT_URL}"]`)) {
        const s = document.createElement("script");
        s.src = SCRIPT_URL;
        s.async = true;
        document.head.appendChild(s);
      }
    }
    return () => {
      if (id !== undefined) w.turnstile?.remove(id);
      id = undefined;
      onToken(null);
    };
  }, [siteKey, onToken, onReset]);

  return <div ref={box} className="min-h-[65px]" />;
}
