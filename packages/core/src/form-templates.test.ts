import { describe, expect, it } from "vitest";
import { FormDefinition } from "./form.ts";
import { CreateFormInput } from "./form-meta.ts";
import { publishProblems } from "./form-publish.ts";
import { FORM_TEMPLATES, templateForm } from "./form-templates.ts";
import { PLANS, type PlanKey } from "./plans.ts";

const plans = Object.keys(PLANS) as PlanKey[];

describe("templateForm", () => {
  it.each(FORM_TEMPLATES)("%s is a valid draft", (t) => {
    expect(FormDefinition.safeParse(templateForm(t).draft).success).toBe(true);
  });

  it("waitlist publishes as it is on every plan", () => {
    const { draft } = templateForm("waitlist");
    for (const plan of plans) expect(publishProblems(draft, "waitlist", plan)).toEqual([]);
  });

  it("blank starts with one question and one thank-you page, and publishes as it is", () => {
    const { kind, draft } = templateForm("blank");
    expect(kind).toBe("form");
    expect(draft.questions).toHaveLength(1);
    expect(draft.endings).toHaveLength(1);
    for (const plan of plans) expect(publishProblems(draft, "contact", plan)).toEqual([]);
  });

  it("waitlist asks for the email first, required, then an optional name", () => {
    const { kind, draft } = templateForm("waitlist");
    expect(kind).toBe("waitlist");
    expect(draft.questions.map((q) => [q.type, q.required])).toEqual([
      ["email", true],
      ["short_text", false],
    ]);
    expect(draft.endings?.[0]).toMatchObject({ confetti: true, share: true });
  });

  it("returns new objects each time", () => {
    const a = templateForm("waitlist");
    a.draft.questions.pop();
    expect(templateForm("waitlist").draft.questions).toHaveLength(2);
  });
});

describe("CreateFormInput template", () => {
  const base = { projectId: "0193f1e2-0000-7000-8000-000000000000", name: "A" };

  it.each(FORM_TEMPLATES)("accepts %s", (template) => {
    expect(CreateFormInput.safeParse({ ...base, template }).success).toBe(true);
  });

  it.each([undefined, "", "Waitlist", "survey"])("refuses %s", (template) => {
    expect(CreateFormInput.safeParse({ ...base, template }).success).toBe(false);
  });
});
