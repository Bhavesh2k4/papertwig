"use client";

import type { FormProblem } from "@papertwig/core";
import { Badge } from "@papertwig/ui/components/badge";
import { Button } from "@papertwig/ui/components/button";
import { ExternalLinkIcon } from "lucide-react";
import { useState } from "react";
import type { PublishActionResult } from "../../../../(app)/forms/actions";

export type Live = { number: number; upToDate: boolean } | null;

type Publish = (input: { id: string; revision: number }) => Promise<PublishActionResult>;

/**
 * Where the form is, or will be, and whether the saved draft differs from what is live. The
 * address opens through `openHref` (the app's /open route), so the owner's visit is not
 * counted in analytics.
 */
export function LiveStatus({
  url,
  openHref,
  live,
  stopped,
}: {
  url: string;
  openHref: string;
  live: Live;
  /** The account's locked responses closed its forms. */
  stopped: boolean;
}) {
  const address = url.replace(/^https?:\/\//, "");
  if (!live) {
    return (
      <p className="truncate text-sm text-muted-foreground">Draft · will publish at {address}</p>
    );
  }
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <span>
        {stopped ? "Closed" : "Live"} · version {live.number} at
      </span>
      <a
        href={openHref}
        target="_blank"
        rel="noopener"
        className="inline-flex min-w-0 items-center gap-1 truncate font-semibold text-foreground underline-offset-4 hover:underline"
      >
        {address}
        <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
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
