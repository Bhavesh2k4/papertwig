import { describe, expect, it } from "vitest";
import { ADD_TESTIMONIAL_ERRORS } from "./testimonial.ts";
import {
  IMPORT_ERRORS,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ROWS,
  IMPORT_PROBLEMS_SHOWN,
  ImportTestimonialFields,
  missingColumnsMessage,
  parseTestimonialCsv,
  repeatedColumnMessage,
} from "./testimonial-import.ts";

const enc = new TextEncoder();
const csv = (text: string) => enc.encode(text);
const parse = (text: string) => parseTestimonialCsv(csv(text));

describe("parseTestimonialCsv", () => {
  it("reads the columns in any case and order, trims, and ignores others", () => {
    expect(
      parse(
        " Rating ,NAME,Text,Source,role\r\n5, Ada Lovelace ,Lovely tool,email,Founder\r\n4,Grace,Fast,,\r\n",
      ),
    ).toEqual({
      ok: true,
      rows: [
        { rating: 5, name: "Ada Lovelace", text: "Lovely tool", role: "Founder" },
        { rating: 4, name: "Grace", text: "Fast", role: "" },
      ],
    });
  });

  it("works without a role column, and drops Excel's byte order mark", () => {
    expect(parse("\uFEFFname,text,rating\nAda,Good,3")).toEqual({
      ok: true,
      rows: [{ rating: 3, name: "Ada", text: "Good", role: "" }],
    });
  });

  it("reads quoted cells with commas, quotes and line breaks", () => {
    const result = parse('name,text,rating\n"Lovelace, Ada","She said ""wow"",\nthen more",5\n');
    expect(result).toEqual({
      ok: true,
      rows: [{ rating: 5, name: "Lovelace, Ada", text: 'She said "wow",\nthen more', role: "" }],
    });
  });

  it("finds a semicolon delimiter (a European Excel)", () => {
    expect(parse("name;text;rating\nAda;Good, really;4\n")).toMatchObject({
      ok: true,
      rows: [{ name: "Ada", text: "Good, really", rating: 4 }],
    });
  });

  it("keeps a cell that looks like a formula as plain text", () => {
    expect(parse('name,text,rating\n=HYPERLINK("x"),+1 great,5')).toMatchObject({
      ok: true,
      rows: [{ name: '=HYPERLINK("x")', text: "+1 great" }],
    });
  });

  it("skips blank rows but numbers problems by spreadsheet row", () => {
    const result = parse("name,text,rating\n\nAda,Good,5\n,,\nGrace,,9\n");
    expect(result).toEqual({
      ok: false,
      message: IMPORT_ERRORS.rows,
      problems: [`Row 5: ${ADD_TESTIMONIAL_ERRORS.rating} ${ADD_TESTIMONIAL_ERRORS.text}`],
    });
  });

  it("takes only a rating of exactly 1 to 5", () => {
    for (const rating of ["0", "6", "4.5", "4.0", "★★★★", "0x5", "5e0", "", "five"]) {
      const result = parse(`name,text,rating\nAda,Good,"${rating}"`);
      expect(result, rating).toEqual({
        ok: false,
        message: IMPORT_ERRORS.rows,
        problems: [`Row 2: ${ADD_TESTIMONIAL_ERRORS.rating}`],
      });
    }
    expect(parse("name,text,rating\nAda,Good, 4 ")).toMatchObject({ ok: true });
  });

  it("checks lengths as a dashboard add does", () => {
    const long = "x".repeat(2001);
    const result = parse(`name,text,rating,role\n${"n".repeat(81)},${long},5,${"r".repeat(101)}`);
    expect(result).toEqual({
      ok: false,
      message: IMPORT_ERRORS.rows,
      problems: [
        `Row 2: ${ADD_TESTIMONIAL_ERRORS.text} ${ADD_TESTIMONIAL_ERRORS.name} ${ADD_TESTIMONIAL_ERRORS.role}`,
      ],
    });
  });

  it("treats a short row's missing cells as empty", () => {
    expect(parse("name,text,rating\nAda,Good")).toMatchObject({
      ok: false,
      problems: [`Row 2: ${ADD_TESTIMONIAL_ERRORS.rating}`],
    });
  });

  it("lists the first problems and counts the rest", () => {
    const rows = Array.from({ length: 30 }, () => "Ada,Good,9").join("\n");
    const result = parse(`name,text,rating\n${rows}`);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toHaveLength(IMPORT_PROBLEMS_SHOWN + 1);
    expect(result.problems?.at(-1)).toBe("And 10 more rows.");
  });

  it("names a quoted cell that is never closed", () => {
    const result = parse('name,text,rating\nAda,"Good,5\nGrace,Fine,4');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toContain("Row 2: a quoted cell is not closed.");
  });

  it("needs the three columns, each once", () => {
    expect(parse("name,words,stars\nAda,Good,5")).toEqual({
      ok: false,
      message: missingColumnsMessage(["text", "rating"]),
    });
    expect(parse("name,text,rating,Name\nAda,Good,5,Ada")).toEqual({
      ok: false,
      message: repeatedColumnMessage("name"),
    });
    expect(parse("")).toEqual({
      ok: false,
      message: missingColumnsMessage(["name", "text", "rating"]),
    });
  });

  it("refuses a file with no rows", () => {
    expect(parse("name,text,rating\r\n\r\n")).toEqual({ ok: false, message: IMPORT_ERRORS.empty });
  });

  it("refuses more rows than one import takes", () => {
    const rows = Array.from({ length: IMPORT_MAX_ROWS + 1 }, () => "Ada,Good,5").join("\n");
    expect(parse(`name,text,rating\n${rows}`)).toEqual({
      ok: false,
      message: IMPORT_ERRORS.tooMany,
    });
    const fits = Array.from({ length: IMPORT_MAX_ROWS }, () => "Ada,Good,5").join("\n");
    expect(parse(`name,text,rating\n${fits}`).ok).toBe(true);
  });

  it("refuses a file that is not UTF-8, as a legacy Excel saves it", () => {
    // "Zoë" in Windows-1252: 0xEB alone is not UTF-8.
    const bytes = new Uint8Array([...csv("name,text,rating\nZo"), 0xeb, ...csv(",Good,5")]);
    expect(parseTestimonialCsv(bytes)).toEqual({ ok: false, message: IMPORT_ERRORS.encoding });
    expect(parse("name,text,rating\nZoë,Très bien,5")).toMatchObject({
      ok: true,
      rows: [{ name: "Zoë", text: "Très bien" }],
    });
  });

  it("refuses a file over the size cap before reading it", () => {
    expect(parseTestimonialCsv(new Uint8Array(IMPORT_MAX_BYTES + 1))).toEqual({
      ok: false,
      message: IMPORT_ERRORS.tooBig,
    });
  });
});

describe("ImportTestimonialFields", () => {
  const key = "0190a000-0000-7000-8000-000000000001";
  it("needs the permission tick and the import's key", () => {
    expect(ImportTestimonialFields.safeParse({ permission: "yes", importKey: key }).success).toBe(
      true,
    );
    expect(ImportTestimonialFields.safeParse({ importKey: key }).success).toBe(false);
    expect(ImportTestimonialFields.safeParse({ permission: "yes", importKey: "x" }).success).toBe(
      false,
    );
  });
});
