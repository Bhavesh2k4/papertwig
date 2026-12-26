import type { Question } from "@papertwig/core";
import { suggestEmail } from "@papertwig/core/email-hint";
import { EMAIL_CODE_DIGITS } from "@papertwig/core/form-rules";
import { useState } from "react";
import type { EmailCodes } from "./types";

type Sent = { email: string; id: string };

const addressOf = (q: Question, raw: Record<string, unknown>): string => {
  const answer = raw[q.id];
  const parts = q.type === "contact" && typeof answer === "object" ? answer : null;
  const v = parts && "email" in parts ? parts.email : q.type === "email" ? answer : "";
  return typeof v === "string" ? v.trim() : "";
};
// Every fix is a free mail provider's, which "Only business emails" refuses.
const typoOf = (q: Question, email: string) =>
  q.type === "email" && q.businessOnly ? null : suggestEmail(email);

/**
 * What an email question does between OK and the next page (owner, 2026-12-26): asks once about
 * a likely typo, a contact's email too, then, where the owner asks for it and `codes` can send,
 * has the visitor type the code emailed to them. The submit route checks the code again.
 */
export function useEmailStep(codes: EmailCodes | undefined) {
  /** The address already asked about, by question: OK again keeps it as typed. */
  const [typos, setTypos] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<Record<string, Sent>>({});
  const [confirmed, setConfirmed] = useState<Record<string, Sent>>({});
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState("");

  const needsCode = (q: Question, raw: Record<string, unknown>, done = confirmed) => {
    const email = addressOf(q, raw);
    return Boolean(codes && q.type === "email" && q.verify && email && done[q.id]?.email !== email);
  };
  const typo = (q: Question, raw: Record<string, unknown>) => typoOf(q, addressOf(q, raw));

  const send = async (id: string, email: string): Promise<string | null> => {
    if (!codes) return null;
    const result = await codes.send(id, email);
    if (!result.ok) return result.message;
    setSent((s) => ({ ...s, [id]: { email, id: result.id } }));
    setCode("");
    setProblem("");
    return null;
  };

  return {
    code,
    problem,
    setCode: (v: string) => {
      setCode(v.replace(/\D/g, "").slice(0, EMAIL_CODE_DIGITS));
      setProblem("");
    },
    /** Another code for the same address; false when it could not be sent. */
    again: async (id: string, email: string): Promise<boolean> => {
      const failed = await send(id, email);
      if (failed) setProblem(failed);
      return !failed;
    },
    needsCode,
    /** The fix to offer under the question, once OK was pressed on this address. */
    suggestion: (q: Question, raw: Record<string, unknown>) =>
      typos[q.id] === addressOf(q, raw) ? typo(q, raw) : null,
    /** The address a code was sent to, while the question waits for it. */
    waiting: (q: Question, raw: Record<string, unknown>) =>
      needsCode(q, raw) && sent[q.id]?.email === addressOf(q, raw) ? addressOf(q, raw) : null,
    /** The codes that confirmed each address, for the submit route. */
    proofs: (done = confirmed) =>
      Object.fromEntries(Object.entries(done).map(([q, { id }]) => [q, id])),
    /** The server no longer takes these: ask again. */
    forget: (ids: string[]) =>
      setConfirmed((c) => Object.fromEntries(Object.entries(c).filter(([q]) => !ids.includes(q)))),
    /** True when these questions still have something to ask before going on. */
    holds: (questions: readonly Question[], raw: Record<string, unknown>) =>
      questions.some(
        (q) => needsCode(q, raw) || (typo(q, raw) && typos[q.id] !== addressOf(q, raw)),
      ),
    /** Asks the next thing, or takes the code typed. `confirmed` when nothing is left to ask. */
    async run(
      questions: readonly Question[],
      raw: Record<string, unknown>,
    ): Promise<{ confirmed: Record<string, Sent> } | { problems: Record<string, string> }> {
      let done = confirmed;
      for (const q of questions) {
        const email = addressOf(q, raw);
        if (typo(q, raw) && typos[q.id] !== email) {
          setTypos((t) => ({ ...t, [q.id]: email }));
          return { problems: {} };
        }
        if (!codes || !needsCode(q, raw, done)) continue;
        const last = sent[q.id];
        if (last?.email !== email) {
          const failed = await send(q.id, email);
          return { problems: failed ? { [q.id]: failed } : {} };
        }
        if (code.length < EMAIL_CODE_DIGITS) {
          setProblem(`Enter the ${EMAIL_CODE_DIGITS}-digit code.`);
          return { problems: {} };
        }
        const result = await codes.check(last.id, code);
        if (!result.ok) {
          setProblem(result.message);
          return { problems: {} };
        }
        done = { ...done, [q.id]: last };
        setConfirmed(done);
        setCode("");
      }
      return { confirmed: done };
    },
  };
}
