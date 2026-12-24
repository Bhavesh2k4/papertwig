import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { BOM, csvLines } from "./csv.ts";
import type { FormDefinition } from "./form.ts";
import type { Question } from "./form-questions.ts";
import {
  answerCell,
  type ExportResponse,
  exportColumns,
  exportHeader,
  exportRow,
} from "./response-export.ts";

const q = (question: Question): Question => question;
const NAME = q({ id: "name", type: "short_text", label: "Name", required: false });
const COLOUR = q({
  id: "colour",
  type: "single_choice",
  label: "Colour",
  required: false,
  options: [
    { id: "r", label: "Red" },
    { id: "g", label: "=Green" },
  ],
});
const FILES = q({
  id: "cv",
  type: "file_upload",
  label: "CV",
  required: false,
  maxFiles: 2,
  maxFileBytes: 1024,
  kinds: ["pdf"],
});

const def = (
  questions: Question[],
  hidden: string[] = [],
  variables: string[] = [],
): FormDefinition => ({
  layout: "steps",
  questions,
  hiddenFields: hidden.map((id) => ({ id })),
  variables: variables.map((id) => ({ id, initial: 0 })),
});

const response = (over: Partial<ExportResponse> = {}): ExportResponse => ({
  id: "0193b3a0-0000-7000-8000-000000000001",
  createdAt: new Date("2026-12-13T09:05:07.123Z"),
  answers: {},
  hidden: {},
  variables: {},
  files: new Map(),
  ...over,
});

/** The file as the route streams it, read back into rows. */
function roundTrip(columns: ReturnType<typeof exportColumns>, rows: ExportResponse[]) {
  const csv =
    BOM + csvLines([exportHeader(columns)]) + csvLines(rows.map((r) => exportRow(columns, r)));
  expect(csv.startsWith(BOM)).toBe(true);
  const out = Papa.parse<string[]>(csv.slice(1), { skipEmptyLines: true });
  expect(out.errors).toEqual([]);
  return out.data;
}

describe("exportColumns", () => {
  it("puts the live questions first, then removed ones, then hidden fields", () => {
    const live = def([COLOUR, { ...NAME, label: "Full name" }], ["utm"]);
    const old = def([NAME, FILES, COLOUR], ["utm", "ref"]);
    const columns = exportColumns([live, old]);
    expect(exportHeader(columns)).toEqual([
      "Submitted (UTC)",
      "Response ID",
      "Colour",
      "Full name",
      "CV (removed)",
      "utm",
      "ref",
    ]);
  });

  it("ends with the variables, each once, even one an older version had as a hidden field", () => {
    const live = def([NAME], ["utm"], ["score"]);
    const old = def([NAME], ["score"], ["points"]);
    expect(exportHeader(exportColumns([live, old])).slice(3)).toEqual([
      "utm",
      "score",
      "score",
      "points",
    ]);
  });

  it("has only the fixed columns without versions", () => {
    expect(exportHeader(exportColumns([]))).toEqual(["Submitted (UTC)", "Response ID"]);
  });
});

describe("exportRow", () => {
  it("fills answers by question id, whatever version they came from", () => {
    const columns = exportColumns([def([COLOUR, NAME], ["utm"]), def([NAME, FILES])]);
    const rows = roundTrip(columns, [
      response({
        answers: { name: "Ada", colour: "r", cv: ["u1", "u2"] },
        hidden: { utm: "news" },
        files: new Map([["u1", "cv.pdf"]]),
      }),
      response({ answers: { colour: "g" } }),
    ]);
    expect(rows.slice(1)).toEqual([
      [
        "2026-12-13 09:05:07",
        "0193b3a0-0000-7000-8000-000000000001",
        "Red",
        "Ada",
        "cv.pdf, (file removed)",
        "news",
      ],
      ["2026-12-13 09:05:07", "0193b3a0-0000-7000-8000-000000000001", "'=Green", "", "", ""],
    ]);
  });

  it("writes a variable as a number, and nothing where a response has none", () => {
    const columns = exportColumns([def([NAME], [], ["score", "total"])]);
    const rows = roundTrip(columns, [
      response({ variables: { score: 0, total: -2.5 } }),
      response(),
    ]);
    expect(rows.slice(1).map((r) => r.slice(3))).toEqual([
      ["0", "-2.5"],
      ["", ""],
    ]);
  });

  it.each([
    ['=HYPERLINK("http://x")', '\'=HYPERLINK("http://x")'],
    ["+1+1", "'+1+1"],
    ["-2+3", "'-2+3"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\tcmd", "'\tcmd"],
    ["\rcmd", "'\rcmd"],
    ["=\ncmd|' /C calc'!A0", "'=\ncmd|' /C calc'!A0"],
    ["a=1", "a=1"],
    ['one, "two"\nthree 🦉', 'one, "two"\nthree 🦉'],
  ])("writes %j safely in answers, hidden fields and labels", (value, cell) => {
    const columns = exportColumns([
      def([{ ...NAME, label: value }], [value.replace(/\W/g, "") || "h"]),
    ]);
    const hiddenId = columns[1]?.kind === "hidden" ? columns[1].id : "";
    const rows = roundTrip(columns, [
      response({ answers: { name: value }, hidden: { [hiddenId]: value } }),
    ]);
    expect(rows[0]?.[2]).toBe(cell);
    expect(rows[1]?.[2]).toBe(cell);
    expect(rows[1]?.[3]).toBe(cell);
  });
});

describe("answerCell", () => {
  const none = new Map<string, string>();

  it("is empty when not answered", () => {
    expect(answerCell(NAME, undefined, none)).toBe("");
  });

  it("names the parts of an address, a contact and a matrix", () => {
    const address = q({
      id: "a",
      type: "address",
      label: "Address",
      required: false,
      parts: { line1: "required", city: "optional" },
    });
    expect(answerCell(address, { line1: "1 Leaf St", city: "Oslo" }, none)).toBe(
      "Address line 1: 1 Leaf St; City: Oslo",
    );
    const contact = q({
      id: "c",
      type: "contact",
      label: "Contact",
      required: false,
      parts: { name: "required", email: "required" },
    });
    expect(answerCell(contact, { name: "Ada", email: "ada@example.test" }, none)).toBe(
      "Name: Ada; Email: ada@example.test",
    );
  });

  it("says Signed for a signature and gives file names for uploads", () => {
    const sign = q({ id: "s", type: "signature", label: "Sign", required: false });
    expect(answerCell(sign, "u9", none)).toBe("Signed");
    expect(answerCell(FILES, ["u1"], new Map([["u1", "=cmd.pdf"]]))).toBe("=cmd.pdf");
  });

  it("shows an answer that does not match its question as it was stored", () => {
    expect(answerCell(COLOUR, ["r", "g"], none)).toBe('["r","g"]');
  });
});
