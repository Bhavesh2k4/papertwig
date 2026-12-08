// What an uploaded file really is, from its own bytes (Phase 3 slice 6; ARCHITECTURE.md,
// Upload). The name and the type the browser sends are never trusted. Written here rather
// than taken from a library: REUSE.md lists upload checks as ours, and we accept only a
// short list of formats. Anything not on it is refused, so SVG, HTML, XML and scripts can
// never be stored. No Zod, so client code may import it.

import type { FileKind } from "./form-rules.ts";

export type SniffedFile = {
  /** Stored as the upload's content type and served with it. */
  mime: string;
  /** The extension the served file name gets, whatever the visitor called it. */
  ext: string;
  kind: FileKind;
};

const PNG: SniffedFile = { mime: "image/png", ext: "png", kind: "image" };
const JPEG: SniffedFile = { mime: "image/jpeg", ext: "jpg", kind: "image" };
const GIF: SniffedFile = { mime: "image/gif", ext: "gif", kind: "image" };
const WEBP: SniffedFile = { mime: "image/webp", ext: "webp", kind: "image" };
const PDF: SniffedFile = { mime: "application/pdf", ext: "pdf", kind: "pdf" };
const DOC: SniffedFile = { mime: "application/msword", ext: "doc", kind: "document" };
const DOCX: SniffedFile = {
  mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ext: "docx",
  kind: "document",
};
const ODT: SniffedFile = {
  mime: "application/vnd.oasis.opendocument.text",
  ext: "odt",
  kind: "document",
};
const RTF: SniffedFile = { mime: "application/rtf", ext: "rtf", kind: "document" };
const TXT: SniffedFile = { mime: "text/plain", ext: "txt", kind: "document" };

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

function startsWith(bytes: Uint8Array, prefix: readonly number[], at = 0): boolean {
  if (bytes.length < at + prefix.length) return false;
  return prefix.every((b, i) => bytes[at + i] === b);
}

/** The file's type, or null when it is not one we accept. */
export function sniffFile(bytes: Uint8Array): SniffedFile | null {
  if (bytes.length === 0) return null;
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return PNG;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return JPEG;
  if (startsWith(bytes, ascii("GIF87a")) || startsWith(bytes, ascii("GIF89a"))) return GIF;
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return WEBP;
  if (startsWith(bytes, ascii("%PDF-"))) return PDF;
  // Compound File Binary: Word 97-2003. Excel and installers share the container, but they
  // are only ever served as a download named .doc, never opened by us.
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return DOC;
  if (startsWith(bytes, ascii("{\\rtf1"))) return RTF;
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return sniffZip(bytes);
  return isPlainText(bytes) ? TXT : null;
}

// --- ZIP: only Word documents (.docx) and OpenDocument text (.odt) ---------------------

const ODT_MIMETYPE = ascii("application/vnd.oasis.opendocument.text");

function sniffZip(bytes: Uint8Array): SniffedFile | null {
  // OpenDocument puts an uncompressed `mimetype` entry first (ODF 1.2, part 3, 3.3).
  if (startsWith(bytes, ascii("mimetype"), 30) && u16(bytes, 26) === 8) {
    const start = 30 + 8 + u16(bytes, 28);
    const stored = u16(bytes, 8) === 0 && u32(bytes, 18) === ODT_MIMETYPE.length;
    return stored && startsWith(bytes, ODT_MIMETYPE, start) ? ODT : null;
  }
  const names = zipNames(bytes);
  if (names?.has("[Content_Types].xml") && names.has("word/document.xml")) return DOCX;
  return null;
}

const u16 = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const u32 = (b: Uint8Array, at: number) => (u16(b, at) | (u16(b, at + 2) << 16)) >>> 0;

const MAX_ZIP_ENTRIES = 10_000;

/** Entry names from the ZIP's central directory, or null when it cannot be read. */
function zipNames(bytes: Uint8Array): Set<string> | null {
  // End of central directory: 22 bytes plus a comment of up to 65,535 bytes, at the end.
  const lowest = Math.max(0, bytes.length - 22 - 0xffff);
  let end = -1;
  for (let i = bytes.length - 22; i >= lowest; i--) {
    if (u32(bytes, i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const count = u16(bytes, end + 10);
  let at = u32(bytes, end + 16);
  if (count > MAX_ZIP_ENTRIES) return null;
  const names = new Set<string>();
  const decoder = new TextDecoder("utf-8", { fatal: false, ignoreBOM: false });
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.length || u32(bytes, at) !== 0x02014b50) return null;
    const nameLength = u16(bytes, at + 28);
    const next = at + 46 + nameLength + u16(bytes, at + 30) + u16(bytes, at + 32);
    if (next > bytes.length) return null;
    names.add(decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)));
    at = next;
  }
  return names;
}

// --- Plain text --------------------------------------------------------------------------

/**
 * UTF-8 with no control characters other than tab, line breaks and form feed, and not
 * markup: text whose first visible character is `<` could be HTML, SVG or XML, so it is
 * refused rather than guessed about.
 */
function isPlainText(bytes: Uint8Array): boolean {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return false;
  }
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the point is to find them
  if (/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/.test(text)) return false;
  return !text.replace(/^﻿/, "").trimStart().startsWith("<");
}

// --- What each place accepts -------------------------------------------------------------

/** A drawn signature is always a PNG (the renderer's signature pad saves one). */
export function isSignatureFile(file: SniffedFile): boolean {
  return file.mime === PNG.mime;
}

/** A picture-choice image: any image type we accept. */
export function isPictureFile(file: SniffedFile): boolean {
  return file.kind === "image";
}

/** A file question allows the kinds its owner ticked. */
export function fileKindAllowed(file: SniffedFile, kinds: readonly FileKind[]): boolean {
  return kinds.includes(file.kind);
}

// --- The name a file is served with ------------------------------------------------------

const NAME_MAX = 120;

/**
 * The visitor's file name, cleaned for a Content-Disposition header and the dashboard:
 * no path, no control or bidirectional characters, at most 120 characters, and the
 * extension of what the bytes are (so `invoice.pdf.exe` that is really a PNG is served as
 * `invoice.pdf.png`, and nothing is ever served under an executable's name).
 */
export function servedFileName(name: string, file: SniffedFile): string {
  const cleaned = (name.split(/[\\/]/).pop() ?? "")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: removing them
    .replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩"]/g, "")
    .replace(/\.[A-Za-z0-9]{1,8}$/, "")
    .trim();
  // By code point, so a cut never splits an emoji into half a surrogate pair.
  const base = Array.from(cleaned)
    .slice(0, NAME_MAX - file.ext.length - 1)
    .join("")
    .trim();
  return `${base || "file"}.${file.ext}`;
}
