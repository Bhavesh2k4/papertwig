import { describe, expect, it } from "vitest";
import { blankQuestion, emptyForm } from "./form-edit.ts";
import { formSlug } from "./form-meta.ts";
import { PUBLISH_ERRORS, PublishFormInput, publishProblems } from "./form-publish.ts";

const MB = 1024 * 1024;

function withQuestions(...questions: ReturnType<typeof blankQuestion>[]) {
  return { ...emptyForm(), questions };
}

function fileQuestion(maxFileBytes: number) {
  const q = blankQuestion("file_upload", "upload");
  if (q.type !== "file_upload") throw new Error("not a file question");
  return { ...q, label: "Your file", maxFileBytes };
}

const email = { ...blankQuestion("email", "email"), label: "Email" };

describe("publishProblems", () => {
  it("passes a complete form", () => {
    expect(publishProblems(withQuestions(email), "waitlist", "free")).toEqual([]);
  });

  it("refuses an empty form", () => {
    expect(publishProblems(emptyForm(), "waitlist", "free")).toEqual([
      { path: [], message: PUBLISH_ERRORS.empty },
    ]);
  });

  it("refuses files larger than the workspace's plan allows", () => {
    const big = withQuestions(email, fileQuestion(25 * MB));
    const problems = publishProblems(big, "waitlist", "free");
    expect(problems).toHaveLength(1);
    expect(problems[0]?.path).toEqual(["questions", 1, "maxFileBytes"]);
    expect(problems[0]?.message).toContain("10 MB");
    expect(publishProblems(big, "waitlist", "starter")).toEqual([]);
    expect(publishProblems(withQuestions(fileQuestion(10 * MB)), "w2", "free")).toEqual([]);
  });

  it("refuses broken logic, with the same paths the builder shows", () => {
    const name = { ...blankQuestion("short_text", "name"), label: "Name" };
    const jumpBack = withQuestions(email, { ...name, rules: [{ jump: { question: "email" } }] });
    const problems = publishProblems(jumpBack, "waitlist", "free");
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every((p) => p.path[0] === "questions")).toBe(true);
  });

  it("refuses a reserved address and anything that is not a form", () => {
    expect(publishProblems(withQuestions(email), "api", "free")).toEqual([
      { path: [], message: PUBLISH_ERRORS.reservedSlug },
    ]);
    expect(publishProblems(null, "waitlist", "free").length).toBeGreaterThan(0);
    expect(publishProblems({ layout: "steps" }, "waitlist", "free").length).toBeGreaterThan(0);
  });
});

describe("PublishFormInput", () => {
  it("needs a form id and a revision", () => {
    const id = "0193a9f2-7b1c-7c3e-9a4b-1234567890ab";
    expect(PublishFormInput.parse({ id, revision: 3, workspaceId: "x" })).toEqual({
      id,
      revision: 3,
    });
    expect(PublishFormInput.safeParse({ id, revision: -1 }).success).toBe(false);
    expect(PublishFormInput.safeParse({ id: "1 or 1=1", revision: 0 }).success).toBe(false);
  });
});

describe("formSlug and reserved paths", () => {
  it("never gives a form a path the pages Worker keeps", () => {
    expect(formSlug("API")).toBe("api-form");
    expect(formSlug("Files")).toBe("files-form");
    expect(formSlug("Feedback")).toBe("feedback-form");
    expect(formSlug("roadmap")).toBe("roadmap-form");
    expect(formSlug("Changelog")).toBe("changelog-form");
    expect(formSlug("API keys")).toBe("api-keys");
  });
});
