import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  fileKindAllowed,
  isPictureFile,
  isSignatureFile,
  servedFileName,
  sniffFile,
} from "./file-sniff.ts";

const enc = new TextEncoder();
const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? Array.from(enc.encode(p)) : p)));

// A ZIP with stored (uncompressed) entries, enough for the central directory reader.
function zip(entries: [string, string][]): Uint8Array {
  const le16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
  const le32 = (n: number) => [...le16(n & 0xffff), ...le16(n >>> 16)];
  const local: number[] = [];
  const central: number[] = [];
  for (const [name, content] of entries) {
    const n = Array.from(enc.encode(name));
    const c = Array.from(enc.encode(content));
    const offset = local.length;
    // biome-ignore format: one header field per group
    local.push(...le32(0x04034b50), ...le16(20), ...le16(0), ...le16(0), ...le16(0), ...le16(0),
      ...le32(0), ...le32(c.length), ...le32(c.length), ...le16(n.length), ...le16(0), ...n, ...c);
    // biome-ignore format: one header field per group
    central.push(...le32(0x02014b50), ...le16(20), ...le16(20), ...le16(0), ...le16(0), ...le16(0),
      ...le16(0), ...le32(0), ...le32(c.length), ...le32(c.length), ...le16(n.length), ...le16(0),
      ...le16(0), ...le16(0), ...le16(0), ...le32(0), ...le32(offset), ...n);
  }
  // biome-ignore format: one record field per group
  const end = [...le32(0x06054b50), ...le16(0), ...le16(0), ...le16(entries.length),
    ...le16(entries.length), ...le32(central.length), ...le32(local.length), ...le16(0)];
  return new Uint8Array([...local, ...central, ...end]);
}

const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "rest");
const DOCX = zip([
  ["[Content_Types].xml", "<Types/>"],
  ["word/document.xml", "<w:document/>"],
]);
const ODT = zip([
  ["mimetype", "application/vnd.oasis.opendocument.text"],
  ["content.xml", "<office:document-content/>"],
]);

describe("sniffFile", () => {
  it("knows every accepted format by its bytes", () => {
    const cases: [Uint8Array, string][] = [
      [PNG, "image/png"],
      [bytes([0xff, 0xd8, 0xff, 0xe0], "JFIF"), "image/jpeg"],
      [bytes("GIF89a..."), "image/gif"],
      [bytes("GIF87a..."), "image/gif"],
      [bytes("RIFF", [1, 0, 0, 0], "WEBPVP8 "), "image/webp"],
      [bytes("%PDF-1.7\n"), "application/pdf"],
      [bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], "x"), "application/msword"],
      [bytes("{\\rtf1\\ansi hello}"), "application/rtf"],
      [DOCX, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
      [ODT, "application/vnd.oasis.opendocument.text"],
      [bytes("Hello,\tworld\r\nSecond line ünïcødé"), "text/plain"],
    ];
    for (const [file, mime] of cases) expect(sniffFile(file)?.mime, mime).toBe(mime);
  });

  it("refuses SVG, HTML and XML, however they start", () => {
    for (const text of [
      "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
      "<?xml version='1.0'?><svg/>",
      "<!DOCTYPE html><html></html>",
      "<html><body>hi</body></html>",
      "  \n\t<script>alert(1)</script>",
      "\uFEFF<svg/>",
      "\uFEFF  <html>",
    ]) {
      expect(sniffFile(enc.encode(text)), text).toBeNull();
    }
  });

  it("refuses unknown binaries, empty files and broken text", () => {
    expect(sniffFile(new Uint8Array())).toBeNull();
    expect(sniffFile(bytes("MZ", [0x90, 0, 3, 0]))).toBeNull(); // Windows executable
    expect(sniffFile(bytes([0x7f], "ELF"))).toBeNull();
    expect(sniffFile(bytes("hello", [0], "world"))).toBeNull(); // NUL
    expect(sniffFile(bytes("caf", [0xc3]))).toBeNull(); // cut UTF-8
    expect(sniffFile(bytes("text with \u001b[31m escape"))).toBeNull();
    expect(sniffFile(bytes([0x89, 0x50, 0x4e]))).toBeNull(); // truncated PNG signature
    expect(sniffFile(bytes("RIFF", [1, 0, 0, 0], "WAVEfmt "))).toBeNull(); // audio, not WebP
  });

  it("takes only Word and OpenDocument text from ZIP files", () => {
    expect(sniffFile(zip([["a.txt", "hi"]]))).toBeNull();
    // A Java archive or Excel workbook is a ZIP too.
    expect(sniffFile(zip([["META-INF/MANIFEST.MF", "Main-Class: X"]]))).toBeNull();
    expect(
      sniffFile(
        zip([
          ["[Content_Types].xml", "<Types/>"],
          ["xl/workbook.xml", "<workbook/>"],
        ]),
      ),
    ).toBeNull();
    // OpenDocument spreadsheet, and a `mimetype` entry that lies about its length.
    expect(
      sniffFile(zip([["mimetype", "application/vnd.oasis.opendocument.spreadsheet"]])),
    ).toBeNull();
    expect(sniffFile(zip([["mimetype", "application/vnd.oasis.opendocument.textX"]]))).toBeNull();
    // A truncated archive, and one whose central directory points past the end.
    expect(sniffFile(DOCX.subarray(0, DOCX.length - 10))).toBeNull();
    const broken = DOCX.slice();
    broken[broken.length - 6] = 0xff;
    expect(sniffFile(broken)).toBeNull();
  });

  it("never throws on any bytes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 300 }), (b) => {
        sniffFile(b);
        sniffFile(new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...b]));
      }),
    );
  });

  it("says what each place accepts", () => {
    const png = sniffFile(PNG);
    const jpeg = sniffFile(bytes([0xff, 0xd8, 0xff, 0xdb]));
    const pdf = sniffFile(bytes("%PDF-1.4"));
    if (!png || !jpeg || !pdf) throw new Error("fixtures");
    expect(isSignatureFile(png)).toBe(true);
    expect(isSignatureFile(jpeg)).toBe(false);
    expect(isPictureFile(jpeg)).toBe(true);
    expect(isPictureFile(pdf)).toBe(false);
    expect(fileKindAllowed(pdf, ["pdf"])).toBe(true);
    // A PNG sent to a question that takes only PDFs, whatever it is called.
    expect(fileKindAllowed(png, ["pdf"])).toBe(false);
    expect(fileKindAllowed(png, ["document", "image"])).toBe(true);
  });
});

describe("servedFileName", () => {
  const png = sniffFile(PNG);
  if (!png) throw new Error("fixture");

  it("gives the extension of what the bytes are", () => {
    expect(servedFileName("photo.png", png)).toBe("photo.png");
    expect(servedFileName("invoice.pdf.exe", png)).toBe("invoice.pdf.png");
    expect(servedFileName("report.PDF", png)).toBe("report.png");
    expect(servedFileName("no extension", png)).toBe("no extension.png");
  });

  it("drops paths, quotes, control and direction characters", () => {
    expect(servedFileName("C:\\Users\\me\\a.png", png)).toBe("a.png");
    expect(servedFileName("../../etc/passwd", png)).toBe("passwd.png");
    expect(servedFileName('a"b\r\nc.png', png)).toBe("abc.png");
    expect(servedFileName("evil\u202Egnp.exe", png)).toBe("evilgnp.png");
    expect(servedFileName("", png)).toBe("file.png");
    expect(servedFileName("...png", png)).toBe("...png");
    expect(servedFileName(" \u0000 .png", png)).toBe("file.png");
  });

  it("is at most 120 characters and never splits a character", () => {
    const name = servedFileName(`${"😀".repeat(200)}.png`, png);
    expect(Array.from(name).length).toBeLessThanOrEqual(120);
    expect(name.endsWith(".png")).toBe(true);
    expect(name).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});
