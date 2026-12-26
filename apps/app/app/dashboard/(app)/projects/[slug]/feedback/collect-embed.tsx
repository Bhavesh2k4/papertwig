"use client";

import {
  type BoardEmbed,
  boardSnippet,
  LAUNCHER_LABEL,
  LAUNCHER_LABEL_MAX,
  launcherSnippet,
} from "@papertwig/core/embed-snippet";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useId } from "react";
import { CopyButton } from "../../../../copy-button";
import { Segments } from "../testimonials/walls/wall-segments";

export type EmbedKind = "button" | BoardEmbed;

const KINDS: readonly { value: EmbedKind; name: string }[] = [
  { value: "button", name: "Button" },
  { value: "roadmap", name: "Roadmap" },
  { value: "changelog", name: "Changelog" },
];
const NOTES: Record<EmbedKind, { what: string; paste: string }> = {
  button: {
    what: "Sits in the corner of your own site and opens your updates and top ideas. A red dot means a post the visitor hasn’t seen.",
    paste: "Paste it before the closing body tag of your site. New words need the new code.",
  },
  roadmap: {
    what: "Shows your planned, in-progress and shipped ideas in a page of your own site.",
    paste: "Paste it where the roadmap should be. It fills the width there.",
  },
  changelog: {
    what: "Shows your 10 newest posts in a page of your own site.",
    paste: "Paste it where the changelog should be. It fills the width there.",
  },
};

/** What the owner can put on their own site (apps/widget), and the code for it. */
export function CollectEmbed({
  boardUrl,
  kind,
  onKind,
  words,
  onWords,
}: {
  boardUrl: string;
  kind: EmbedKind;
  onKind: (kind: EmbedKind) => void;
  /** On the button. */
  words: string;
  onWords: (words: string) => void;
}) {
  const id = useId();
  const { origin } = new URL(boardUrl);
  const code = kind === "button" ? launcherSnippet(origin, words) : boardSnippet(origin, kind);
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="grid grid-cols-[minmax(0,1fr)] gap-4 p-[18px]"
    >
      <div className="grid gap-2.5">
        <h2 id={`${id}-heading`} className="text-sm font-semibold">
          Embed
        </h2>
        <Segments label="What to embed" options={KINDS} value={kind} onChange={onKind} />
        <p className="text-[0.8125rem] text-pretty text-muted-foreground">{NOTES[kind].what}</p>
      </div>
      {kind === "button" ? (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-words`}>Words on the button</Label>
          <Input
            id={`${id}-words`}
            value={words}
            maxLength={LAUNCHER_LABEL_MAX}
            placeholder={LAUNCHER_LABEL}
            autoComplete="off"
            onChange={(e) => onWords(e.target.value)}
          />
        </div>
      ) : null}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">Code</span>
          <CopyButton value={code} label="Copy the code for your site" />
        </div>
        <pre
          data-testid="embed-snippet"
          className="overflow-x-auto rounded-sm border border-border bg-background px-3 py-2.5 font-mono text-xs leading-relaxed"
        >
          <code>{code}</code>
        </pre>
        <p className="text-[0.8125rem] text-muted-foreground">{NOTES[kind].paste}</p>
      </div>
    </section>
  );
}
