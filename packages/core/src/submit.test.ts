import { describe, expect, it } from "vitest";
import { FormDefinition } from "./form.ts";
import { answerUploads, isHoneypotFilled, problemsByQuestion, SubmitBody } from "./submit.ts";

const ID1 = "0193b0a0-0000-7000-8000-000000000001";
const ID2 = "0193b0a0-0000-7000-8000-000000000002";

const def = FormDefinition.parse({
  layout: "single",
  questions: [
    { id: "name", type: "short_text", label: "Name", required: false },
    {
      id: "cv",
      type: "file_upload",
      label: "CV",
      required: false,
      maxFiles: 2,
      maxFileBytes: 1024,
      kinds: ["pdf"],
    },
    { id: "sig", type: "signature", label: "Sign", required: false },
  ],
});

describe("answerUploads", () => {
  it("lists file and signature ids by question, and nothing else", () => {
    expect(answerUploads(def, { name: ID1, cv: [ID1, ID2], sig: ID2 })).toEqual([
      { questionId: "cv", ids: [ID1, ID2] },
      { questionId: "sig", ids: [ID2] },
    ]);
  });

  it("is empty when no files were answered", () => {
    expect(answerUploads(def, { name: "Ann" })).toEqual([]);
  });
});

describe("problemsByQuestion", () => {
  it("keeps the first message per answered question and drops the rest", () => {
    expect(
      problemsByQuestion([
        { path: ["answers", "name"], message: "First" },
        { path: ["answers", "name"], message: "Second" },
        { path: ["answers", "cv", 0], message: "Bad file" },
        { path: ["hidden", "src"], message: "Invalid value." },
        { path: [], message: "Whole" },
      ]),
    ).toEqual({ name: "First", cv: "Bad file" });
  });
});

describe("isHoneypotFilled", () => {
  it.each([
    [undefined, false],
    ["", false],
    ["   ", false],
    ["x", true],
  ])("%j is %s", (value, filled) => {
    expect(isHoneypotFilled(value)).toBe(filled);
  });
});

describe("SubmitBody", () => {
  const ok = { versionId: ID1, idempotencyKey: ID2, answers: {} };
  it("accepts the page's body", () => {
    expect(SubmitBody.safeParse({ ...ok, turnstileToken: "t", website: "" }).success).toBe(true);
  });
  it.each([
    ["no version", { ...ok, versionId: undefined }],
    ["no key", { ...ok, idempotencyKey: undefined }],
    ["a key that is not a uuid", { ...ok, idempotencyKey: "1" }],
    ["a long honeypot", { ...ok, website: "x".repeat(1001) }],
  ])("refuses %s", (_n, body) => {
    expect(SubmitBody.safeParse(body).success).toBe(false);
  });
});
