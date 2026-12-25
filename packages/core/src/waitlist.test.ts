import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./form.ts";
import { publishProblems } from "./form-publish.ts";
import { templateForm } from "./form-templates.ts";
import {
  hashVerifyToken,
  newVerifyToken,
  normaliseEmail,
  VERIFY_TOKEN_PATTERN,
  WAITLIST_ERRORS,
  waitlistEmailQuestion,
  waitlistProblems,
} from "./waitlist.ts";

const name = { id: "n", type: "short_text", label: "Name", required: false } as const;
const email = { id: "m", type: "email", label: "Email", required: true } as const;
const other = { id: "o", type: "short_text", label: "Other", required: false } as const;
const def = (questions: FormDefinition["questions"], rest: Partial<FormDefinition> = {}) =>
  ({ layout: "steps", questions, ...rest }) as FormDefinition;
const messages = (d: FormDefinition) => waitlistProblems(d).map((p) => p.message);

describe("waitlistEmailQuestion", () => {
  it("is the first required email question with no show-if rule", () => {
    const optional = { ...email, id: "m0", required: false };
    const shownIf: FormDefinition["questions"][number] = {
      ...email,
      id: "m1",
      showIf: { match: "all", conditions: [{ left: { answer: "n" }, op: "answered" }] },
    };
    expect(waitlistEmailQuestion(def([name, optional, shownIf, email]))?.id).toBe("m");
    expect(waitlistEmailQuestion(def([name, optional, shownIf]))).toBeUndefined();
  });
});

describe("waitlistProblems", () => {
  it("accepts the template and an email question anywhere every visitor reaches", () => {
    expect(waitlistProblems(templateForm("waitlist").draft)).toEqual([]);
    expect(waitlistProblems(def([name, other, email]))).toEqual([]);
  });

  it("refuses a waitlist with no required, always shown email question", () => {
    expect(messages(def([name, { ...email, required: false }]))).toEqual([WAITLIST_ERRORS.noEmail]);
  });

  it("refuses a jump over the email question, to a later question or an ending", () => {
    const over = { ...name, rules: [{ jump: { question: "o" } }] };
    expect(messages(def([over, email, other]))).toEqual([WAITLIST_ERRORS.skipped]);
    const conditional: FormDefinition["questions"][number] = {
      ...name,
      rules: [
        {
          when: { match: "all", conditions: [{ left: { answer: "n" }, op: "answered" }] },
          jump: { ending: "e1" },
        },
      ],
    };
    const endings = [{ id: "e1", title: "Bye" }];
    expect(waitlistProblems(def([conditional, email], { endings }))[0]).toEqual({
      path: ["questions", 1],
      message: WAITLIST_ERRORS.skipped,
    });
  });

  it("allows a rule over it that nobody's answers can use", () => {
    const never: FormDefinition["questions"][number] = {
      ...name,
      required: true,
      rules: [
        {
          when: { match: "all", conditions: [{ left: { answer: "n" }, op: "not_answered" }] },
          jump: { question: "o" },
        },
      ],
    };
    expect(waitlistProblems(def([never, email, other]))).toEqual([]);
  });

  it("allows jumps that land on the email question or start after it", () => {
    const onto = { ...name, rules: [{ jump: { question: "m" } }] };
    const after = { ...email, rules: [{ jump: { question: "o2" } }] };
    expect(
      waitlistProblems(def([onto, other, after, { ...other, id: "o1" }, { ...other, id: "o2" }])),
    ).toEqual([]);
  });

  it("is part of publishing a waitlist only", () => {
    const plain = def([name]);
    expect(publishProblems(plain, "list", "free", "waitlist").map((p) => p.message)).toEqual([
      WAITLIST_ERRORS.noEmail,
    ]);
    expect(publishProblems(plain, "list", "free", "form")).toEqual([]);
    expect(publishProblems(plain, "list", "free")).toEqual([]);
  });
});

describe("emails and tokens", () => {
  it("compares emails trimmed and lower-cased, plus-addresses kept", () => {
    expect(normaliseEmail("  Ada@Example.COM ")).toBe("ada@example.com");
    expect(normaliseEmail("ada+news@example.com")).toBe("ada+news@example.com");
  });

  it("makes distinct url-safe tokens and stores only their hash", async () => {
    const a = newVerifyToken();
    const b = newVerifyToken();
    expect(a).toMatch(VERIFY_TOKEN_PATTERN);
    expect(a).not.toBe(b);
    const hash = await hashVerifyToken(a);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(await hashVerifyToken(a));
    expect(hash).not.toBe(await hashVerifyToken(b));
  });
});
