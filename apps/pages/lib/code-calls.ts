import { askGoogle } from "./ask-google.ts";

// The browser's side of an emailed code, on a form and on the testimonial page: one address
// sends it and another takes what the visitor types. Sending uses up a bot-check token. A third
// takes Google's word for the address instead (ask-google.ts).

const FAILED = "That did not go through. Check your connection and try again.";
const WAIT = "Please finish the check below, then try again.";

type Reply = { ok?: unknown; id?: unknown; email?: unknown; message?: unknown };
type Failed = { ok: false; message: string };

export function codeCalls({
  send,
  check,
  google,
  token,
  onUsed,
}: {
  send: string;
  check: string;
  google: string;
  token: () => Promise<string | null>;
  /** The token is spent: get a fresh one for the next send or the submit. */
  onUsed: () => void;
}) {
  const post = async (url: string, body: object): Promise<Reply> => {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      return ((await res.json().catch(() => null)) as Reply | null) ?? {};
    } catch {
      return {};
    }
  };
  const failed = ({ message }: Reply): Failed => ({
    ok: false,
    message: typeof message === "string" ? message : FAILED,
  });
  return {
    async send(body: object): Promise<{ ok: true; id: string } | Failed> {
      const turnstileToken = await token();
      if (!turnstileToken) return { ok: false, message: WAIT };
      const reply = await post(send, { ...body, turnstileToken });
      onUsed();
      return reply.ok === true && typeof reply.id === "string"
        ? { ok: true, id: reply.id }
        : failed(reply);
    },
    async check(body: object): Promise<{ ok: true } | Failed> {
      const reply = await post(check, body);
      return reply.ok === true ? { ok: true } : failed(reply);
    },
    async google(body: object): Promise<{ ok: true; id: string; email: string } | Failed> {
      const asked = await askGoogle();
      if (!asked.ok) return asked;
      const { ticket, nonce } = asked;
      const reply = await post(google, { ...body, ticket, nonce });
      return reply.ok === true && typeof reply.id === "string" && typeof reply.email === "string"
        ? { ok: true, id: reply.id, email: reply.email }
        : failed(reply);
    },
  };
}
