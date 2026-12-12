"use client";

import { createContext, useContext } from "react";

// What the builder's picture editor and preview need to upload and show a form's pictures
// (Phase 3 slice 6). Pictures are served from the form's own pages host, never from the
// app; uploads go to the app's /api/forms/<id>/images, which checks the owner.
export type BuilderFiles = {
  formId: string;
  /** `https://<project>.papertwig.link`: where this form's pictures are served. */
  filesOrigin: string;
};

const FilesContext = createContext<BuilderFiles | null>(null);
export const FilesProvider = FilesContext.Provider;

export function useBuilderFiles(): BuilderFiles {
  const files = useContext(FilesContext);
  if (!files) throw new Error("useBuilderFiles outside the builder");
  return files;
}

export const pictureUrl = (files: BuilderFiles, imageId: string) =>
  `${files.filesOrigin}/files/${imageId}`;

export type PictureUploadResult = { ok: true; id: string } | { ok: false; message: string };

const FAILED = "The picture could not be saved. Please try again.";

/** Sends one image to the app, which checks it and stores it for this form. */
export async function uploadPicture(files: BuilderFiles, file: File): Promise<PictureUploadResult> {
  try {
    const res = await fetch(`/api/forms/${files.formId}/images`, {
      method: "POST",
      body: file,
      headers: {
        "content-type": "application/octet-stream",
        "x-file-name": encodeURIComponent(file.name),
      },
    });
    const body: unknown = await res.json().catch(() => null);
    if (typeof body === "object" && body !== null) {
      const b = body as { ok?: unknown; id?: unknown; message?: unknown };
      if (b.ok === true && typeof b.id === "string") return { ok: true, id: b.id };
      if (typeof b.message === "string") return { ok: false, message: b.message };
    }
    return { ok: false, message: FAILED };
  } catch {
    return { ok: false, message: FAILED };
  }
}
