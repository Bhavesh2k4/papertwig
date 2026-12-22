import { z } from "zod";
import {
  fileKindAllowed,
  isPictureFile,
  isSignatureFile,
  type SniffedFile,
  servedFileName,
  sniffFile,
} from "./file-sniff.ts";
import type { FormDefinition } from "./form.ts";
import { FORM_LIMITS, isSafeId } from "./form-rules.ts";
import { PLANS, type PlanKey } from "./plans.ts";
import { FORM_SLUG_MAX, SLUG_PATTERN } from "./project-rules.ts";

// What an upload may be, and how one is stored (Phase 3 slice 6; ARCHITECTURE.md, Upload).
// The pages Worker uses this for a visitor's file, the app Worker for an owner's
// picture-choice image; each first checks who may upload where, then calls storeUpload.
// Sizes are the smaller of the place's own cap and the workspace's plan (plans.ts).

/** The query of a visitor's upload: `/uploads?form=<form slug>&question=<question id>`. */
export const UploadQuery = z.object({
  form: z.string().max(FORM_SLUG_MAX).regex(SLUG_PATTERN),
  question: z.string().refine(isSafeId),
});

export type UploadRule = {
  maxBytes: number;
  accepts: (file: SniffedFile) => boolean;
};

/**
 * The rule for a visitor's file sent to `questionId` of a live form, or null when that
 * question does not exist or does not take files. A signature is always a PNG.
 */
export function answerUploadRule(
  definition: FormDefinition,
  questionId: string,
  plan: PlanKey,
): UploadRule | null {
  const planBytes = PLANS[plan].limits.fileBytes;
  const q = definition.questions.find((x) => x.id === questionId);
  if (q?.type === "file_upload") {
    const kinds = q.kinds;
    return {
      maxBytes: Math.min(q.maxFileBytes, planBytes),
      accepts: (f) => fileKindAllowed(f, kinds),
    };
  }
  if (q?.type === "signature") {
    return { maxBytes: Math.min(FORM_LIMITS.signatureBytes, planBytes), accepts: isSignatureFile };
  }
  return null;
}

/** The rule for an owner's picture-choice image. */
export function pictureUploadRule(plan: PlanKey): UploadRule {
  return {
    maxBytes: Math.min(FORM_LIMITS.pictureBytes, PLANS[plan].limits.fileBytes),
    accepts: isPictureFile,
  };
}

/** What visitors and owners are told. Never says more than they need. */
export const UPLOAD_ERRORS = {
  badRequest: "This upload could not be read. Please try again.",
  notTaking: "This form is not taking files here.",
  tooBig: (maxBytes: number) => `Files here can be up to ${fileSize(maxBytes)}.`,
  empty: "This file is empty.",
  type: "This type of file is not accepted here.",
  storage: "This form cannot take more files right now.",
  tooMany: "Too many uploads at once. Please wait a minute and try again.",
  failed: "The file could not be saved. Please try again.",
} as const;

const MB = 2 ** 20;
/** `10 MB`, `512 KB`: sizes as people read them (MB = 2^20 bytes, DECISIONS slice 2). */
export function fileSize(bytes: number): string {
  return bytes >= MB ? `${Math.round((bytes / MB) * 10) / 10} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

export type UploadResponse = { ok: true; id: string } | { ok: false; message: string };

export function uploadReply(status: number, body: UploadResponse): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export type StoreDeps = {
  newId: () => string;
  put: (id: string, bytes: Uint8Array, contentType: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Records the upload within the workspace's storage (the database's job). */
  record: (row: {
    id: string;
    name: string;
    size: number;
    contentType: string;
  }) => Promise<{ ok: true } | { ok: false; error: "over_storage" | "form_not_found" }>;
};

/**
 * Reads the request body up to the rule's size, decides its type from its bytes, stores
 * it, then records it. If it cannot be recorded (out of storage, form deleted, database
 * error) the stored file is removed again. Answers 201 with the new upload's id.
 */
export async function storeUpload(
  request: Request,
  rule: UploadRule,
  deps: StoreDeps,
): Promise<Response> {
  const refuse = (status: number, message: string) => uploadReply(status, { ok: false, message });
  const declared = Number(request.headers.get("content-length") ?? Number.NaN);
  if (!Number.isSafeInteger(declared) || declared < 0) return refuse(411, UPLOAD_ERRORS.badRequest);
  if (declared > rule.maxBytes) return refuse(413, UPLOAD_ERRORS.tooBig(rule.maxBytes));
  const bytes = await readCapped(request.body, rule.maxBytes);
  if (bytes === "too_big") return refuse(413, UPLOAD_ERRORS.tooBig(rule.maxBytes));
  if (bytes.byteLength === 0) return refuse(400, UPLOAD_ERRORS.empty);

  const file = sniffFile(bytes);
  if (!file || !rule.accepts(file)) return refuse(415, UPLOAD_ERRORS.type);

  const id = deps.newId();
  const name = servedFileName(safeDecode(request.headers.get("x-file-name") ?? ""), file);
  await deps.put(id, bytes, file.mime);
  let recorded: Awaited<ReturnType<StoreDeps["record"]>>;
  try {
    recorded = await deps.record({ id, name, size: bytes.byteLength, contentType: file.mime });
  } catch (err) {
    await deps.remove(id);
    throw err;
  }
  if (!recorded.ok) {
    await deps.remove(id);
    return recorded.error === "over_storage"
      ? refuse(413, UPLOAD_ERRORS.storage)
      : refuse(404, UPLOAD_ERRORS.notTaking);
  }
  return uploadReply(201, { ok: true, id });
}

/** The whole body, or "too_big" as soon as it passes `max` bytes (whatever was declared). */
export async function readCapped(
  body: ReadableStream<Uint8Array> | null,
  max: number,
): Promise<Uint8Array<ArrayBuffer> | "too_big"> {
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return "too_big";
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/**
 * A multipart body of at most `max` bytes (whatever was declared): "too_big" past it, null
 * when it is not multipart or cannot be read. For a file sent with a few text fields (a
 * testimonial and its avatar, Phase 8; a CSV import).
 */
export async function readMultipart(
  request: Request,
  max: number,
): Promise<FormData | "too_big" | null> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) return null;
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > max) return "too_big";
  const bytes = await readCapped(request.body, max);
  if (bytes === "too_big") return bytes;
  try {
    return await new Request("https://form.invalid/", {
      method: "POST",
      headers: { "content-type": type },
      body: bytes,
    }).formData();
  } catch {
    return null;
  }
}

/** A form's text parts by name (the last of a repeated one); files are left out. */
export function textFields(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (typeof value === "string") out[name] = value;
  }
  return out;
}

/** A file part with bytes; an empty file input still sends a part, with none. */
export async function filePart(form: FormData, name: string): Promise<Uint8Array | null> {
  const file = form.get(name);
  return file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null;
}

// The browser sends the name URI-encoded (headers carry only Latin-1); a broken one is no name.
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}
