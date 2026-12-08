"use client";

import type { FormDefinition } from "@papertwig/core";
import { FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";

// Answers are not stored until the Submit slice (Phase 3 slice 7), and files until the
// Uploads slice (6). Until then the form says so instead of pretending to send.
const submit: Submit = async () => ({
  ok: false,
  message: "This form is not taking responses yet. Please try again later.",
});
const upload: Upload = async () => ({
  ok: false,
  message: "This form is not taking files yet.",
});

export function PublicForm({
  definition,
  hidden,
}: {
  definition: FormDefinition;
  hidden: Record<string, string>;
}) {
  return <FormRenderer definition={definition} hidden={hidden} onSubmit={submit} upload={upload} />;
}
