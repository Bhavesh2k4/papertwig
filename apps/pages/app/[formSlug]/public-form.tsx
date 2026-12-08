"use client";

import type { FormDefinition } from "@papertwig/core";
import { FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";

// Answers are not stored until the Submit slice (Phase 3 slice 7). Until then the form
// says so instead of pretending to send.
const submit: Submit = async () => ({
  ok: false,
  message: "This form is not taking responses yet. Please try again later.",
});

const FAILED = "The file could not be saved. Please try again.";

// Files go to this host's /uploads (Phase 3 slice 6), which checks them again by their
// bytes. The name travels URI-encoded because headers carry only Latin-1.
function uploader(formSlug: string): Upload {
  return async (questionId, file) => {
    const query = new URLSearchParams({ form: formSlug, question: questionId });
    try {
      const res = await fetch(`/uploads?${query}`, {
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
  };
}

/** Picture-choice images are public on the form's own host. */
const imageUrl = (imageId: string) => `/files/${imageId}`;

export function PublicForm({
  formSlug,
  definition,
  hidden,
}: {
  formSlug: string;
  definition: FormDefinition;
  hidden: Record<string, string>;
}) {
  return (
    <FormRenderer
      definition={definition}
      hidden={hidden}
      onSubmit={submit}
      upload={uploader(formSlug)}
      imageUrl={imageUrl}
    />
  );
}
