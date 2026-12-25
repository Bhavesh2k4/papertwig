import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./form.ts";
import type { Question } from "./form-questions.ts";
import {
  actionMessage,
  answerSummary,
  answerView,
  INBOX_PAGE_SIZE,
  InboxQuery,
  inboxColumns,
  ResponsesInput,
  SEARCH_MAX,
} from "./inbox.ts";

const ID = "0190f5a0-0000-7000-8000-000000000001";
const ID2 = "0190f5a0-0000-7000-8000-000000000002";

const opts = [
  { id: "a", label: "Apple" },
  { id: "b", label: "Banana" },
];
const q = <T extends Question["type"]>(type: T, extra: object = {}) =>
  ({ id: "q", label: "Q", required: false, type, ...extra }) as Extract<Question, { type: T }>;

describe("InboxQuery", () => {
  it("defaults to the newest responses in the Inbox", () => {
    expect(InboxQuery.parse({})).toEqual({ view: "inbox", q: "", before: undefined });
  });

  it("reads the view, a trimmed search and a cursor", () => {
    expect(InboxQuery.parse({ view: "spam", q: "  ann ", before: ID })).toEqual({
      view: "spam",
      q: "ann",
      before: ID,
    });
  });

  it("falls back instead of failing on bad or repeated params", () => {
    expect(InboxQuery.parse({ view: "trash", before: "1 or 1=1", q: ["x", "y"] })).toEqual({
      view: "inbox",
      q: "x",
      before: undefined,
    });
  });

  it("cuts a long search", () => {
    expect(InboxQuery.parse({ q: "a".repeat(SEARCH_MAX + 50) }).q).toHaveLength(SEARCH_MAX);
  });
});

describe("ResponsesInput", () => {
  it("takes a form, an action and distinct ids", () => {
    expect(ResponsesInput.parse({ formId: ID, action: "spam", ids: [ID2, ID2] })).toEqual({
      formId: ID,
      action: "spam",
      ids: [ID2],
    });
  });

  it("refuses no ids, too many, bad ids and unknown actions", () => {
    const ok = { formId: ID, action: "delete", ids: [ID2] };
    expect(ResponsesInput.safeParse({ ...ok, ids: [] }).success).toBe(false);
    expect(
      ResponsesInput.safeParse({ ...ok, ids: Array(INBOX_PAGE_SIZE + 1).fill(ID2) }).success,
    ).toBe(false);
    expect(ResponsesInput.safeParse({ ...ok, ids: ["x"] }).success).toBe(false);
    expect(ResponsesInput.safeParse({ ...ok, formId: "x" }).success).toBe(false);
    expect(ResponsesInput.safeParse({ ...ok, action: "archive" }).success).toBe(false);
  });
});

describe("actionMessage", () => {
  it("says what happened to how many", () => {
    expect(actionMessage("delete", 1)).toBe("Deleted 1 response.");
    expect(actionMessage("spam", 3)).toBe("Moved 3 responses to Spam.");
    expect(actionMessage("restore", 2)).toBe("Moved 2 responses to the Inbox.");
  });
});

describe("inboxColumns", () => {
  it("takes the first three questions of the live version, or none", () => {
    const def = {
      layout: "single",
      questions: ["a", "b", "c", "d"].map((id) => ({ ...q("short_text"), id })),
    } as FormDefinition;
    expect(inboxColumns(def).map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(inboxColumns(null)).toEqual([]);
  });
});

describe("answerView and answerSummary", () => {
  it("shows text, numbers and dates as they are", () => {
    expect(answerSummary(q("long_text"), "line one\nline two")).toBe("line one\nline two");
    expect(answerSummary(q("number", { integer: false }), 2.5)).toBe("2.5");
    expect(answerSummary(q("date"), "2026-12-10")).toBe("2026-12-10");
    expect(answerSummary(q("nps"), 9)).toBe("9");
    expect(answerSummary(q("short_text"), undefined)).toBe("");
  });

  it("shows choices by their labels, and unknown ids as they are", () => {
    expect(answerSummary(q("single_choice", { options: opts }), "b")).toBe("Banana");
    expect(answerSummary(q("dropdown", { options: opts }), "gone")).toBe("gone");
    expect(answerSummary(q("multiple_choice", { options: opts }), ["a", "b"])).toBe(
      "Apple, Banana",
    );
    expect(answerSummary(q("picture_choice", { options: opts, multiple: false }), "a")).toBe(
      "Apple",
    );
    expect(answerSummary(q("ranking", { options: opts }), ["b", "a"])).toBe("1. Banana, 2. Apple");
    expect(answerSummary(q("rating", { scale: 5 }), 4)).toBe("4 of 5");
  });

  it("shows address, contact and matrix answers line by line", () => {
    expect(answerView(q("address"), { city: "Leeds", line1: "1 Road", country: "GB" })).toEqual({
      kind: "lines",
      lines: [
        { label: "Address line 1", text: "1 Road" },
        { label: "City", text: "Leeds" },
        { label: "Country", text: "GB" },
      ],
    });
    expect(answerSummary(q("contact"), { name: "Ann", email: "a@example.test" })).toBe(
      "Ann, a@example.test",
    );
    const matrix = q("matrix", {
      rows: [
        { id: "r1", label: "Speed" },
        { id: "r2", label: "Price" },
      ],
      columns: opts,
      multiple: true,
    });
    expect(answerView(matrix, { r2: ["a", "b"], r1: "a" })).toEqual({
      kind: "lines",
      lines: [
        { label: "Speed", text: "Apple" },
        { label: "Price", text: "Apple, Banana" },
      ],
    });
  });

  it("gives files and signatures as upload ids", () => {
    expect(answerView(q("file_upload"), [ID, ID2])).toEqual({ kind: "files", ids: [ID, ID2] });
    expect(answerSummary(q("file_upload"), [ID])).toBe("1 file");
    expect(answerSummary(q("file_upload"), [ID, ID2])).toBe("2 files");
    expect(answerView(q("signature"), ID)).toEqual({ kind: "files", ids: [ID] });
    expect(answerSummary(q("signature"), ID)).toBe("Signed");
  });

  it("shows an answer that does not match its question as plain text", () => {
    expect(answerSummary(q("multiple_choice", { options: opts }), 7)).toBe("7");
    expect(answerSummary(q("matrix", { rows: [], columns: opts, multiple: false }), "x")).toBe("x");
    expect(answerSummary(q("address"), ["a"])).toBe('["a"]');
    expect(answerSummary(q("file_upload"), "x")).toBe("x");
    expect(answerSummary(q("short_text"), { a: 1 })).toBe('{"a":1}');
    expect(answerSummary(q("rating", { scale: 5 }), "five")).toBe("five");
  });
});
