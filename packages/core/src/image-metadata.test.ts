import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stripImageMetadata } from "./image-metadata.ts";

const enc = new TextEncoder();
const ascii = (s: string) => Array.from(enc.encode(s));
const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n: number) => [...be16(n >>> 16), ...be16(n & 0xffff)];
const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const has = (haystack: Uint8Array, needle: number[]) =>
  Buffer.from(haystack).includes(Buffer.from(needle));

// --- JPEG ----------------------------------------------------------------------------------

const segment = (marker: number, content: number[]) => [
  0xff,
  marker,
  ...be16(content.length + 2),
  ...content,
];
/** An EXIF APP1 with an Orientation entry and a GPS-looking string, little-endian TIFF. */
function exifApp1(orientation: number | null): number[] {
  const entries =
    orientation === null ? [] : [[0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0]];
  const ifd = [entries.length, 0, ...entries.flat(), 0, 0, 0, 0];
  return segment(0xe1, [
    ...ascii("Exif"),
    0,
    0,
    ...ascii("II"),
    42,
    0,
    8,
    0,
    0,
    0,
    ...ifd,
    ...ascii("GPS 51.5007N 0.1246W"),
  ]);
}
const SCAN = [...segment(0xda, [1, 1, 0, 0, 0x3f, 0]), 0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9];
const JFIF = segment(0xe0, [...ascii("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const ICC = segment(0xe2, [...ascii("ICC_PROFILE"), 0, 1, 1, 9, 9]);
const DQT = segment(0xdb, [0, ...new Array(64).fill(1)]);
function jpeg(...middle: number[][]): Uint8Array {
  return new Uint8Array([0xff, 0xd8, ...middle.flat(), ...SCAN]);
}

describe("stripImageMetadata, JPEG", () => {
  it("drops EXIF, XMP, IPTC and comments and keeps JFIF, the colour profile, tables and the scan", () => {
    const xmp = segment(0xe1, [...ascii("http://ns.adobe.com/xap/1.0/"), 0, ...ascii("<x:xmp/>")]);
    const iptc = segment(0xed, [...ascii("Photoshop 3.0"), 0, ...ascii("Author")]);
    const comment = segment(0xfe, ascii("taken at home"));
    const out = stripImageMetadata(
      jpeg(JFIF, exifApp1(null), xmp, ICC, iptc, comment, DQT),
      "image/jpeg",
    );
    expect(out).toEqual(jpeg(JFIF, ICC, DQT));
  });

  it("keeps a turned photo's orientation, and only that", () => {
    const out = stripImageMetadata(jpeg(JFIF, exifApp1(6), DQT), "image/jpeg");
    expect(out).not.toBeNull();
    if (!out) return;
    expect(has(out, ascii("GPS"))).toBe(false);
    expect(has(out, [0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 6])).toBe(true);
    expect(out.subarray(0, 2)).toEqual(new Uint8Array([0xff, 0xd8]));
    expect(out.subarray(out.length - SCAN.length)).toEqual(new Uint8Array(SCAN));
    // Stripping again changes nothing.
    expect(stripImageMetadata(out, "image/jpeg")).toEqual(out);
  });

  it("adds no orientation for an upright photo", () => {
    expect(stripImageMetadata(jpeg(JFIF, exifApp1(1)), "image/jpeg")).toEqual(jpeg(JFIF));
  });

  it("refuses a JPEG it cannot walk to the scan", () => {
    const ok = jpeg(JFIF, DQT);
    expect(stripImageMetadata(ok.subarray(0, 10), "image/jpeg")).toBeNull();
    expect(stripImageMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg")).toBeNull();
    expect(stripImageMetadata(new Uint8Array([0xff, 0xd8, 0x00, 0x00]), "image/jpeg")).toBeNull();
    // A length running past the end.
    expect(
      stripImageMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0]), "image/jpeg"),
    ).toBeNull();
  });
});

// --- PNG -----------------------------------------------------------------------------------

const chunk = (type: string, data: number[]) => [
  ...be32(data.length),
  ...ascii(type),
  ...data,
  1,
  2,
  3,
  4,
];
const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
const IDAT = chunk("IDAT", [0x78, 0x9c, 1, 2, 3]);
const IEND = chunk("IEND", []);

describe("stripImageMetadata, PNG", () => {
  it("drops text, XMP, EXIF and time chunks and keeps the image's", () => {
    const iccp = chunk("iCCP", [...ascii("sRGB"), 0, 0, 1]);
    const input = new Uint8Array([
      ...SIG,
      ...IHDR,
      ...chunk("tEXt", ascii("Author\0Someone")),
      ...chunk("iTXt", ascii("XML:com.adobe.xmp\0\0\0\0\0<x/>")),
      ...chunk("eXIf", ascii("MM\0*GPS")),
      ...iccp,
      ...chunk("tIME", [7, 234, 12, 22, 1, 2, 3]),
      ...chunk("zTXt", ascii("Comment\0\0x")),
      ...IDAT,
      ...IEND,
      ...ascii("trailing"),
    ]);
    expect(stripImageMetadata(input, "image/png")).toEqual(
      new Uint8Array([...SIG, ...IHDR, ...iccp, ...IDAT, ...IEND]),
    );
  });

  it("refuses a PNG without IHDR first or without IEND", () => {
    expect(stripImageMetadata(new Uint8Array([...SIG, ...IDAT, ...IEND]), "image/png")).toBeNull();
    expect(stripImageMetadata(new Uint8Array([...SIG, ...IHDR, ...IDAT]), "image/png")).toBeNull();
    expect(
      stripImageMetadata(new Uint8Array([...SIG, ...IHDR.slice(0, 10)]), "image/png"),
    ).toBeNull();
  });
});

// --- WebP ----------------------------------------------------------------------------------

const riffChunk = (type: string, data: number[]) => [
  ...ascii(type),
  ...le32(data.length),
  ...data,
  ...(data.length % 2 ? [0] : []),
];
const webp = (...chunks: number[][]) => {
  const body = chunks.flat();
  return new Uint8Array([...ascii("RIFF"), ...le32(body.length + 4), ...ascii("WEBP"), ...body]);
};

describe("stripImageMetadata, WebP", () => {
  it("drops EXIF and XMP chunks, clears their flags and fixes the RIFF size", () => {
    const vp8x = (flags: number) => riffChunk("VP8X", [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const image = riffChunk("VP8L", [0x2f, 0, 0, 0, 0x10, 7]);
    const icc = riffChunk("ICCP", [1, 2, 3]);
    const input = webp(
      vp8x(0x20 | 0x08 | 0x04),
      icc,
      image,
      riffChunk("EXIF", ascii("MM\0*GPS")),
      riffChunk("XMP ", ascii("<x/>")),
    );
    expect(stripImageMetadata(input, "image/webp")).toEqual(webp(vp8x(0x20), icc, image));
  });

  it("keeps a simple WebP as it is", () => {
    const input = webp(riffChunk("VP8 ", [1, 2, 3, 4]));
    expect(stripImageMetadata(input, "image/webp")).toEqual(input);
  });

  it("refuses a WebP whose chunks run past its end", () => {
    const input = webp(riffChunk("VP8 ", [1, 2, 3, 4]));
    expect(stripImageMetadata(input.subarray(0, input.length - 2), "image/webp")).toBeNull();
    expect(stripImageMetadata(webp(), "image/webp")).toBeNull();
  });
});

describe("stripImageMetadata, anything", () => {
  it("refuses other types", () => {
    expect(stripImageMetadata(new Uint8Array([0x47, 0x49, 0x46]), "image/gif")).toBeNull();
  });

  it("never throws on random bytes, and never makes a file longer than it was", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 300 }),
        fc.constantFrom("image/jpeg", "image/png", "image/webp"),
        (tail, mime) => {
          const head =
            mime === "image/jpeg" ? [0xff, 0xd8] : mime === "image/png" ? SIG : ascii("RIFF");
          const input = new Uint8Array([...head, ...tail]);
          const out = stripImageMetadata(input, mime);
          // A JPEG's orientation segment is the one addition (36 bytes at most).
          if (out) expect(out.byteLength).toBeLessThanOrEqual(input.byteLength + 36);
        },
      ),
    );
  });
});
