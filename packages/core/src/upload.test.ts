import { describe, expect, it } from "vitest";
import { sniffFile } from "./file-sniff.ts";
import type { FormDefinition } from "./form.ts";
import { answerUploadRule, fileSize, pictureUploadRule, UploadQuery } from "./upload.ts";

const MB = 2 ** 20;
const def: FormDefinition = {
  layout: "single",
  questions: [
    {
      id: "big",
      type: "file_upload",
      label: "Big",
      required: false,
      maxFiles: 1,
      maxFileBytes: 25 * MB,
      kinds: ["image", "pdf"],
    },
    { id: "sig", type: "signature", label: "Sign", required: true },
    { id: "text", type: "short_text", label: "Text", required: false },
  ],
};

const png = sniffFile(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const jpeg = sniffFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));
const pdf = sniffFile(new TextEncoder().encode("%PDF-1.7"));
const txt = sniffFile(new TextEncoder().encode("hello"));

describe("upload rules", () => {
  it("caps a file question at the smaller of its own size and the plan's", () => {
    expect(answerUploadRule(def, "big", "free")?.maxBytes).toBe(10 * MB);
    expect(answerUploadRule(def, "big", "pro")?.maxBytes).toBe(25 * MB);
  });

  it("accepts only the kinds the question allows", () => {
    const rule = answerUploadRule(def, "big", "free");
    if (!rule || !png || !pdf || !txt) throw new Error("fixtures");
    expect(rule.accepts(png)).toBe(true);
    expect(rule.accepts(pdf)).toBe(true);
    expect(rule.accepts(txt)).toBe(false);
  });

  it("takes only a PNG of at most 512 KB for a signature", () => {
    const rule = answerUploadRule(def, "sig", "pro");
    if (!rule || !png || !jpeg) throw new Error("fixtures");
    expect(rule.maxBytes).toBe(512 * 1024);
    expect(rule.accepts(png)).toBe(true);
    expect(rule.accepts(jpeg)).toBe(false);
  });

  it("has no rule for questions that take no files, or that do not exist", () => {
    expect(answerUploadRule(def, "text", "free")).toBeNull();
    expect(answerUploadRule(def, "nope", "free")).toBeNull();
  });

  it("takes images of at most 2 MB as pictures", () => {
    const rule = pictureUploadRule("free");
    if (!jpeg || !pdf) throw new Error("fixtures");
    expect(rule.maxBytes).toBe(2 * MB);
    expect(rule.accepts(jpeg)).toBe(true);
    expect(rule.accepts(pdf)).toBe(false);
  });

  it("checks the upload query", () => {
    expect(UploadQuery.safeParse({ form: "apply", question: "cv" }).success).toBe(true);
    for (const q of [
      { form: "Apply", question: "cv" },
      { form: "apply", question: "__proto__" },
      { form: "apply", question: "toString" },
      { form: "apply", question: null },
      { form: "a".repeat(61), question: "cv" },
    ]) {
      expect(UploadQuery.safeParse(q).success, JSON.stringify(q)).toBe(false);
    }
  });

  it("writes sizes as people read them", () => {
    expect(fileSize(10 * MB)).toBe("10 MB");
    expect(fileSize(512 * 1024)).toBe("512 KB");
    expect(fileSize(1500)).toBe("2 KB");
  });
});
