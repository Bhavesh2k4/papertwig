import type { EmailCodes } from "@papertwig/ui/form";

const FAILED = "That did not go through. Check your connection and try again.";
const WAIT = "Please finish the check below, then try again.";

type Reply = { ok?: unknown; id?: unknown; message?: unknown };

/**
 * "Verify email" on the live page (lib/email-code.ts): this host's /verify/code sends a code and
 * /verify/code/check takes what the visitor types. Sending uses up a bot-check token.
 */
export function emailCodes({
  formSlug,
  versionId,
  token,
  onUsed,
}: {
  formSlug: string;
  versionId: string;
  token: () => Promise<string | null>;
  /** The token is spent: get a fresh one for the next send or the submit. */
  onUsed: () => void;
}): EmailCodes {
  const post = async (path: string, body: object): Promise<Reply> => {
    try {
      const res = await fetch(`${path}?${new URLSearchParams({ form: formSlug })}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ versionId, ...body }),
      });
      return ((await res.json().catch(() => null)) as Reply | null) ?? {};
    } catch {
      return {};
    }
  };
  const failed = ({ message }: Reply) => ({
    ok: false as const,
    message: typeof message === "string" ? message : FAILED,
  });
  return {
    async send(questionId, email) {
      const turnstileToken = await token();
      if (!turnstileToken) return { ok: false, message: WAIT };
      const reply = await post("/verify/code", { questionId, email, turnstileToken });
      onUsed();
      return reply.ok === true && typeof reply.id === "string"
        ? { ok: true, id: reply.id }
        : failed(reply);
    },
    async check(id, code) {
      const reply = await post("/verify/code/check", { id, code });
      return reply.ok === true ? { ok: true } : failed(reply);
    },
  };
}
