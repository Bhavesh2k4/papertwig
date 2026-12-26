import type { EmailCodes } from "@papertwig/ui/form";
import { codeCalls } from "@/lib/code-calls.ts";

/**
 * "Verify email" on the live page (lib/email-code.ts): this host's /verify/code sends a code and
 * /verify/code/check takes what the visitor types; /verify/google takes Google's word instead.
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
  const form = new URLSearchParams({ form: formSlug });
  const calls = codeCalls({
    send: `/verify/code?${form}`,
    check: `/verify/code/check?${form}`,
    google: `/verify/google?${form}`,
    token,
    onUsed,
  });
  return {
    send: (questionId, email) => calls.send({ versionId, questionId, email }),
    check: (id, code) => calls.check({ versionId, id, code }),
    google: (questionId) => calls.google({ versionId, questionId }),
  };
}
