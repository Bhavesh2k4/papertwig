import { GOOGLE_ERRORS } from "@papertwig/core/google-rules";
import { askGoogle } from "@/lib/ask-google.ts";

/**
 * "Continue with Google" on a vote or comment (lib/voter-google.ts): this browser is then
 * remembered as by an emailed link. Null when it is, else what to say ("" for nothing).
 */
export async function rememberByGoogle(): Promise<string | null> {
  const asked = await askGoogle();
  if (!asked.ok) return asked.message;
  const { ticket, nonce } = asked;
  try {
    const res = await fetch("/feedback/google", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ticket, nonce }),
    });
    const reply = (await res.json()) as { ok?: unknown; message?: unknown };
    if (reply.ok === true) return null;
    return typeof reply.message === "string" ? reply.message : GOOGLE_ERRORS.failed;
  } catch {
    return GOOGLE_ERRORS.failed;
  }
}
