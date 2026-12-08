"use client";

import type { FormDefinition } from "@papertwig/core";
import { Button } from "@papertwig/ui/components/button";
import { FormRenderer, type Submit, type Upload } from "@papertwig/ui/form";
import { RotateCcwIcon } from "lucide-react";
import { useState } from "react";

// The same renderer as the live page (slice 4 acceptance), with nothing sent anywhere:
// submit and uploads are stand-ins until slices 6 and 7.
const submit: Submit = async () => ({ ok: true });
const upload: Upload = async () => ({
  ok: false,
  message: "Uploads work once the form is published.",
});

export function Preview({ draft }: { draft: FormDefinition }) {
  const [run, setRun] = useState(0);
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold">Preview</h2>
        <Button variant="outline" size="sm" onClick={() => setRun((n) => n + 1)}>
          <RotateCcwIcon aria-hidden /> Restart
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Answers here are not saved or sent.</p>
      <div className="rounded-2xl border-2 border-foreground bg-card p-4 sm:p-6">
        {draft.questions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add a question to see it here.</p>
        ) : (
          <FormRenderer key={run} definition={draft} onSubmit={submit} upload={upload} />
        )}
      </div>
    </div>
  );
}
