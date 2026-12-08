"use client";

import type { FormDefinition } from "@papertwig/core";
import { FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";
import { useState } from "react";

// Stand-ins for the pages Worker's routes: uploads (slice 6) and submit (slice 7).
const upload: Upload = async (_questionId, file) => {
  await new Promise((r) => setTimeout(r, 150));
  return file.name.includes("fail")
    ? { ok: false, message: "The server refused this file." }
    : { ok: true, id: crypto.randomUUID() };
};

// A flat square per image, so picture choice has something to show without uploads.
const imageUrl = (id: string) => {
  const hue = (Number.parseInt(id.slice(-2), 16) * 97) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1" fill="hsl(${hue} 70% 80%)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

export function Demo({
  definition,
  hidden,
}: {
  definition: FormDefinition;
  hidden: Record<string, string>;
}) {
  const [sent, setSent] = useState<unknown>(null);
  const onSubmit: Submit = async (response) => {
    await new Promise((r) => setTimeout(r, 300));
    setSent(response);
    return { ok: true };
  };
  return (
    <div className="grid gap-8">
      <FormRenderer
        definition={definition}
        hidden={hidden}
        onSubmit={onSubmit}
        upload={upload}
        imageUrl={imageUrl}
      />
      {sent ? (
        <details className="text-sm">
          <summary>What would be sent</summary>
          <pre data-testid="sent" className="overflow-x-auto whitespace-pre-wrap">
            {JSON.stringify(sent, null, 2)}
          </pre>
        </details>
      ) : null}
    </div>
  );
}
