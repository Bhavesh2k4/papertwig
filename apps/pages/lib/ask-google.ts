import type { GoogleProof } from "@papertwig/core/google-email";
import {
  GOOGLE_ERRORS,
  GOOGLE_MESSAGE,
  GOOGLE_WINDOW_PATH,
  type GoogleFailure,
} from "@papertwig/core/google-rules";

// The browser's side of "Continue with Google" (core google-email.ts): opens the window and waits
// for its ticket. Call it straight from a click, or the browser blocks the window.

export type Asked = ({ ok: true } & GoogleProof) | { ok: false; message: string };

/** `message` is empty when the visitor just closed the window. */
export function askGoogle(): Promise<Asked> {
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const popup = window.open(
    `${GOOGLE_WINDOW_PATH}?n=${nonce}`,
    "_blank",
    "popup,width=500,height=680",
  );
  // Blocked, or cut off by the site this page is embedded in: it could never answer.
  if (!popup) return Promise.resolve({ ok: false, message: GOOGLE_ERRORS.blocked });
  return new Promise((resolve) => {
    const end = (result: Asked) => {
      clearInterval(timer);
      window.removeEventListener("message", onMessage);
      resolve(result);
    };
    // Only that window is heard. What it says is still not trusted: our server opens the ticket.
    const onMessage = (event: MessageEvent) => {
      if (event.source !== popup || event.data?.type !== GOOGLE_MESSAGE) return;
      const { ticket, error } = event.data as { ticket?: unknown; error?: GoogleFailure };
      if (typeof ticket === "string") return end({ ok: true, ticket, nonce });
      end({ ok: false, message: error === "cancelled" ? "" : GOOGLE_ERRORS[error ?? "failed"] });
    };
    window.addEventListener("message", onMessage);
    // Closed by hand. Its last message may still be on its way, so one more turn.
    let closed = false;
    const timer = setInterval(() => {
      if (closed) end({ ok: false, message: "" });
      closed = popup.closed;
    }, 500);
  });
}
