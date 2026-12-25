"use client";

import type { FormProblem } from "@papertwig/core";
import { Badge } from "@papertwig/ui/components/badge";
import { Button } from "@papertwig/ui/components/button";
import { useState } from "react";
import type { PublishActionResult } from "../../../../(app)/forms/actions";

export type Live = { number: number; upToDate: boolean } | null;

type Publish = (input: { id: string; revision: number }) => Promise<PublishActionResult>;

/** A publish just made, for the Share tab to greet: the form's first, or one after it. */
export type JustPublished = "first" | "again" | null;

/** The live version, and whether the saved draft differs from it. */
export function LiveStatus({ live, closed }: { live: Live; closed: boolean }) {
  if (!live) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-subtle-foreground">
      {closed ? "Closed" : "Live"} · version {live.number}
      {live.upToDate ? null : <Badge variant="highlight">Unpublished changes</Badge>}
    </p>
  );
}

/**
 * Publishes the saved draft. Enabled only once every change is saved and nothing on the
 * problems list is left, so what is published is what the owner sees. The server checks
 * the saved draft again and may still refuse it (an empty form, a file size over the plan).
 */
export function PublishButton({
  id,
  ready,
  revision,
  live,
  publish,
  onPublished,
  onProblems,
}: {
  id: string;
  /** Everything saved and no problems listed. */
  ready: boolean;
  revision: () => number;
  live: Live;
  publish: Publish;
  onPublished: (number: number) => void;
  onProblems: (problems: FormProblem[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const upToDate = live?.upToDate === true;

  const run = async () => {
    setBusy(true);
    setNote(null);
    let result: PublishActionResult | undefined;
    try {
      result = await publish({ id, revision: revision() });
    } catch {
      result = undefined;
    }
    setBusy(false);
    if (!result) {
      setNote({ bad: true, text: "Could not publish. Check your connection and try again." });
      return;
    }
    if (result.ok) {
      onPublished(result.number);
      setNote({ bad: false, text: `Published version ${result.number}.` });
      return;
    }
    if (result.error === "invalid") onProblems(result.problems);
    setNote({ bad: true, text: result.message });
  };

  return (
    <div className="flex items-center gap-3">
      <p role="status" className={note?.bad ? "text-sm font-semibold text-destructive" : "sr-only"}>
        {note?.text ?? ""}
      </p>
      <Button
        onClick={run}
        disabled={!ready || busy || upToDate}
        aria-busy={busy}
        className="h-[34px] text-[0.8125rem] max-md:h-9"
      >
        {busy ? "Publishing…" : upToDate ? "Published" : live ? "Publish changes" : "Publish"}
      </Button>
    </div>
  );
}
