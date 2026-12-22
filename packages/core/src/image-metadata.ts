// Removes what a photo says about where and how it was taken before an avatar is stored
// (Phase 8 slice 1; owner, 2026-12-22): EXIF (camera, time, GPS position), XMP, IPTC and
// comments. Written here rather than taken from a library: none small and maintained runs in
// a Worker without decoding the image, and only three formats need it. The image data
// itself is copied byte for byte, never decoded or re-encoded. No Zod, so client code may
// import it.
//
// - JPEG: drops APP1 (EXIF, XMP), APP3 to APP13 (IPTC among them), APP15 and comments.
//   Keeps APP0 (JFIF), APP2 (the colour profile) and APP14 (Adobe's, which says how CMYK
//   colours are stored). A photo's rotation lives in EXIF, so a turned one would show on
//   its side: a new APP1 holding only the Orientation tag replaces the old one.
// - PNG: drops tEXt, zTXt, iTXt (text, XMP), eXIf and tIME.
// - WebP: drops the EXIF and XMP chunks and clears their flags in VP8X.
//
// A file that cannot be walked to its end is refused (null), not stored as it came.

/** The image without its metadata, or null when it is not a well-formed file of `mime`. */
export function stripImageMetadata(bytes: Uint8Array, mime: string): Uint8Array | null {
  if (mime === "image/jpeg") return stripJpeg(bytes);
  if (mime === "image/png") return stripPng(bytes);
  if (mime === "image/webp") return stripWebp(bytes);
  return null;
}

const be16 = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const be32 = (b: Uint8Array, at: number) => ((be16(b, at) << 16) | be16(b, at + 2)) >>> 0;
const le16 = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const le32 = (b: Uint8Array, at: number) => (le16(b, at) | (le16(b, at + 2) << 16)) >>> 0;
const tag = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

// --- JPEG ----------------------------------------------------------------------------------

const SOS = 0xda;
const KEEP_APP = new Set([0xe0, 0xe2, 0xee]);
const COM = 0xfe;

function stripJpeg(b: Uint8Array): Uint8Array | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let orientation = 1;
  let at = 2;
  for (;;) {
    if (b[at] !== 0xff) return null;
    while (b[at] === 0xff) at++; // fill bytes before a marker
    const marker = b[at];
    if (marker === undefined) return null;
    const start = at - 1;
    at++;
    // Markers without a length (TEM, restart markers) should not come before the scan.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) return null;
    if (marker === 0xd9) return null; // the end, before any image data
    if (at + 2 > b.length) return null;
    const end = at + be16(b, at);
    if (end > b.length || end < at + 2) return null;
    if (marker === SOS) {
      // The scan and everything after it (more scans, tables, the end) are image data.
      if (orientation !== 1) parts.splice(1, 0, exifOrientation(orientation));
      parts.push(b.subarray(start));
      return join(parts);
    }
    const isApp = marker >= 0xe0 && marker <= 0xef;
    if (marker === 0xe1) orientation = readOrientation(b.subarray(at + 2, end)) ?? orientation;
    if (!(isApp && !KEEP_APP.has(marker)) && marker !== COM) parts.push(b.subarray(start, end));
    at = end;
  }
}

/** The EXIF Orientation (1 to 8) in an APP1 segment's content, or null. */
function readOrientation(app1: Uint8Array): number | null {
  if (tag(app1, 0) !== "Exif" || app1[4] !== 0 || app1[5] !== 0) return null;
  const tiff = app1.subarray(6);
  const order = tag(tiff, 0).slice(0, 2);
  if (order !== "II" && order !== "MM") return null;
  const u16 = order === "II" ? le16 : be16;
  const u32 = order === "II" ? le32 : be32;
  if (u16(tiff, 2) !== 42) return null;
  const ifd = u32(tiff, 4);
  if (ifd + 2 > tiff.length) return null;
  const count = u16(tiff, ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) return null;
    if (u16(tiff, entry) === 0x0112) {
      const value = u16(tiff, entry + 8);
      return value >= 1 && value <= 8 ? value : null;
    }
  }
  return null;
}

/** An APP1 segment with one EXIF entry, Orientation, and nothing else. */
function exifOrientation(value: number): Uint8Array {
  // biome-ignore format: one field per group
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22,                         // APP1, length 34
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,             // "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // big-endian TIFF, first IFD at 8
    0x00, 0x01,                                     // one entry
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, // Orientation, SHORT, count 1
    0x00, value, 0x00, 0x00,                        // its value
    0x00, 0x00, 0x00, 0x00,                         // no next IFD
  ]);
}

// --- PNG -----------------------------------------------------------------------------------

const PNG_DROP = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

function stripPng(b: Uint8Array): Uint8Array | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!signature.every((x, i) => b[i] === x)) return null;
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let at = 8;
  let first = true;
  while (at < b.length) {
    if (at + 12 > b.length) return null;
    const end = at + 12 + be32(b, at);
    if (end > b.length) return null;
    const type = tag(b, at + 4);
    if (first && type !== "IHDR") return null;
    first = false;
    if (!PNG_DROP.has(type)) parts.push(b.subarray(at, end));
    at = end;
    // Anything after the end chunk is dropped too: it is not part of the image.
    if (type === "IEND") return join(parts);
  }
  return null;
}

// --- WebP ----------------------------------------------------------------------------------

const WEBP_DROP = new Set(["EXIF", "XMP "]);
const VP8X_EXIF = 0x08;
const VP8X_XMP = 0x04;

function stripWebp(b: Uint8Array): Uint8Array | null {
  if (tag(b, 0) !== "RIFF" || tag(b, 8) !== "WEBP") return null;
  const riffEnd = 8 + le32(b, 4);
  if (riffEnd > b.length || riffEnd < 12) return null;
  const parts: Uint8Array[] = [];
  let at = 12;
  while (at < riffEnd) {
    if (at + 8 > riffEnd) return null;
    const size = le32(b, at + 4);
    const end = at + 8 + size + (size % 2); // chunks are padded to an even length
    if (end > riffEnd) return null;
    const type = tag(b, at);
    if (type === "VP8X") {
      const chunk = b.slice(at, end);
      chunk[8] = (chunk[8] ?? 0) & ~(VP8X_EXIF | VP8X_XMP);
      parts.push(chunk);
    } else if (!WEBP_DROP.has(type)) {
      parts.push(b.subarray(at, end));
    }
    at = end;
  }
  if (parts.length === 0) return null;
  const body = join(parts);
  const header = new Uint8Array(12);
  header.set(b.subarray(0, 4), 0);
  const size = body.byteLength + 4;
  header.set([size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >>> 24) & 0xff], 4);
  header.set(b.subarray(8, 12), 8);
  return join([header, body]);
}
