import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { BOM, csvLines, exportFileName } from "./csv.ts";
import type { FormDefinition } from "./form.ts";
import { templateForm } from "./form-templates.ts";
import { SEARCH_MAX } from "./inbox.ts";
import {
  type ExportEntry,
  RemoveEntryInput,
  WaitlistQuery,
  waitlistTable,
} from "./waitlist-owner.ts";

const def = templateForm("waitlist").draft;
const JOINED = new Date("2026-12-13T09:05:07.123Z");

const entry = (over: Partial<ExportEntry> = {}): ExportEntry => ({
  email: "ada@example.test",
  verifiedAt: null,
  position: null,
  joinedAt: JOINED,
  refCode: "abcdefghjk",
  referredBy: null,
  counted: 0,
  pending: 0,
  answers: { q1: "Ada@Example.test", q2: "Ada" },
  ...over,
});

/** The file as the export streams it: the mark, the header, then the rows. */
function waitlistCsv(entries: ExportEntry[], d: FormDefinition | null): string {
  const t = waitlistTable(d);
  return BOM + csvLines([t.header]) + csvLines(entries.map(t.row));
}

/** The CSV read back into rows, without its byte order mark. */
function parse(csv: string): string[][] {
  expect(csv.startsWith("﻿")).toBe(true);
  const out = Papa.parse<string[]>(csv.slice(1), { skipEmptyLines: true });
  expect(out.errors).toEqual([]);
  return out.data;
}

describe("waitlistTable", () => {
  it("has the entry's columns, then each question but the email one", () => {
    const rows = parse(
      waitlistCsv(
        [
          entry({
            verifiedAt: new Date("2026-12-13T10:00:00Z"),
            position: 3,
            referredBy: "bo@example.test",
            counted: 2,
            pending: 1,
          }),
          entry({ email: "cy@example.test", answers: {} }),
        ],
        def,
      ),
    );
    expect(rows).toEqual([
      [
        "Email",
        "Status",
        "Place",
        "Joined (UTC)",
        "Confirmed (UTC)",
        "Ref code",
        "Referred by",
        "Referrals counted",
        "Referrals to confirm",
        "What's your name?",
      ],
      [
        "ada@example.test",
        "Confirmed",
        "3",
        "2026-12-13 09:05:07",
        "2026-12-13 10:00:00",
        "abcdefghjk",
        "bo@example.test",
        "2",
        "1",
        "Ada",
      ],
      [
        "cy@example.test",
        "To confirm",
        "",
        "2026-12-13 09:05:07",
        "",
        "abcdefghjk",
        "",
        "0",
        "0",
        "",
      ],
    ]);
  });

  it("is only the header for an empty list, with CRLF line ends", () => {
    const csv = waitlistCsv([], def);
    expect(csv).toBe(
      "﻿Email,Status,Place,Joined (UTC),Confirmed (UTC),Ref code,Referred by,Referrals counted,Referrals to confirm,What's your name?\r\n",
    );
  });

  it("has no question columns without a definition", () => {
    const [header] = parse(waitlistCsv([entry()], null));
    expect(header?.at(-1)).toBe("Referrals to confirm");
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
  ])("keeps %j from running as a formula", (answer, cell) => {
    const rows = parse(waitlistCsv([entry({ answers: { q2: answer } })], def));
    expect(rows[1]?.at(-1)).toBe(cell);
  });

  it("escapes question labels and quotes commas, quotes and line breaks", () => {
    const own: FormDefinition = {
      ...def,
      questions: [
        ...def.questions,
        { id: "q3", type: "long_text", label: '=Why, "really"?', required: false },
      ],
    };
    const rows = parse(waitlistCsv([entry({ answers: { q3: 'one, "two"\nthree' } })], own));
    expect(rows[0]?.at(-1)).toBe('\'=Why, "really"?');
    expect(rows[1]?.at(-1)).toBe('one, "two"\nthree');
  });
});

describe("inputs", () => {
  it("reads `page` as a number from 1, or the first page", () => {
    expect(WaitlistQuery.parse({ page: "3" }).page).toBe(3);
    expect(WaitlistQuery.parse({ page: ["7", "9"] }).page).toBe(7);
    for (const bad of ["0", "-1", "1.5", "x", "2147483648", ""])
      expect(WaitlistQuery.parse({ page: bad }).page).toBe(1);
    expect(WaitlistQuery.parse({})).toEqual({ page: 1, q: "" });
  });

  it("reads the search trimmed and cut to length", () => {
    expect(WaitlistQuery.parse({ q: "  ada@ " }).q).toBe("ada@");
    expect(WaitlistQuery.parse({ q: ["bo", "cy"] }).q).toBe("bo");
    expect(WaitlistQuery.parse({ q: "a".repeat(SEARCH_MAX + 5) }).q).toHaveLength(SEARCH_MAX);
  });

  it("takes uuids only for Remove", () => {
    const formId = "0193b3a0-0000-7000-8000-000000000001";
    const entryId = "0193b3a0-0000-7000-8000-000000000002";
    expect(RemoveEntryInput.safeParse({ formId, entryId }).success).toBe(true);
    expect(RemoveEntryInput.safeParse({ formId, entryId: "1" }).success).toBe(false);
    // From the dialog's tick box: the join number of the last friend it showed.
    expect(RemoveEntryInput.parse({ formId, entryId, friendsUpTo: "12" }).friendsUpTo).toBe(12);
    expect(RemoveEntryInput.safeParse({ formId, entryId, friendsUpTo: "0" }).success).toBe(false);
  });

  it("names the file after the form and the UTC day", () => {
    expect(exportFileName("waitlist", "launch", new Date("2026-12-13T23:59:00Z"))).toBe(
      "waitlist-launch-2026-12-13.csv",
    );
  });
});
