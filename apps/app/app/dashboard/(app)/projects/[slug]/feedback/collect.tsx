"use client";

import { LAUNCHER_LABEL, LAUNCHER_LABEL_MAX, launcherSnippet } from "@papertwig/core/embed-snippet";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Switch } from "@papertwig/ui/components/switch";
import { cn } from "@papertwig/ui/lib/utils";
import { ExternalLinkIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { CopyButton } from "../../../../copy-button";
import { initialState } from "../../../../form-state";
import { saveBoardSettingsAction } from "./actions";
import { CollectPreview, type PreviewIdea } from "./collect-preview";

// Feedback's Collect (owner's pick, 2026-12-26), laid out as Testimonials' is: the board's
// switch and link over the settings on the left and what people see on the right. The two
// switches save when pressed. The button's words are only in the code, so nothing keeps them.

type Settings = { enabled: boolean; allowNewIdeas: boolean };

export function Collect({
  projectId,
  projectName,
  boardUrl,
  enabled,
  allowNewIdeas,
  ideas,
  posts,
}: Settings & {
  projectId: string;
  projectName: string;
  boardUrl: string;
  ideas: PreviewIdea[];
  /** The latest published posts. */
  posts: { id: string; title: string }[];
}) {
  const [now, setNow] = useState<Settings>({ enabled, allowNewIdeas });
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const [words, setWords] = useState("");
  const save = (change: Partial<Settings>) => {
    const next = { ...now, ...change };
    setNow(next);
    setError(undefined);
    start(async () => {
      const data = new FormData();
      data.set("projectId", projectId);
      if (next.enabled) data.set("enabled", "on");
      if (next.allowNewIdeas) data.set("allowNewIdeas", "on");
      const result = await saveBoardSettingsAction(initialState, data).catch(() => null);
      if (result?.status === "done") return;
      setNow(now);
      setError(result?.message ?? "Could not save. Try again.");
    });
  };

  return (
    <div className="overflow-hidden rounded-sm border border-border bg-card">
      <Strip
        url={boardUrl}
        on={now.enabled}
        pending={pending}
        onChange={(on) => save({ enabled: on })}
      />
      {error ? (
        <p
          role="alert"
          className="border-b border-border px-[18px] py-2.5 text-sm font-medium text-destructive"
        >
          {error}
        </p>
      ) : null}
      <div className="grid lg:grid-cols-[400px_minmax(0,1fr)]">
        <div className="min-w-0 divide-y divide-divider">
          <NewIdeas
            on={now.allowNewIdeas}
            pending={pending}
            onChange={(on) => save({ allowNewIdeas: on })}
          />
          <SiteButton boardUrl={boardUrl} words={words} onWords={setWords} />
        </div>
        <CollectPreview
          projectName={projectName}
          enabled={now.enabled}
          allowNewIdeas={now.allowNewIdeas}
          label={words.trim() || LAUNCHER_LABEL}
          ideas={ideas}
          posts={posts}
        />
      </div>
    </div>
  );
}

function Strip({
  url,
  on,
  pending,
  onChange,
}: {
  url: string;
  on: boolean;
  pending: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-12 flex-wrap items-stretch border-b border-border bg-background">
      <span className="flex items-center gap-2.5 border-r border-border px-[18px] py-2.5">
        <Switch
          id={id}
          size="xs"
          checked={on}
          disabled={pending}
          onCheckedChange={onChange}
          aria-label="Board"
        />
        <label htmlFor={id} className="w-6 text-sm font-medium">
          {on ? "On" : "Off"}
        </label>
      </span>
      <span
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1 px-[18px] py-2",
          !on && "text-subtle-foreground",
        )}
      >
        <span className="min-w-0 truncate font-mono text-[0.8125rem]">
          {url.replace(/^https?:\/\//, "")}
        </span>
        <CopyButton value={url} label="Copy link to the board" />
      </span>
      {on && !pending ? (
        <a
          href={url}
          target="_blank"
          rel="noopener"
          className="inline-flex items-center gap-1.5 border-l border-border px-[18px] text-[0.8125rem] font-medium outline-none hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <ExternalLinkIcon aria-hidden className="size-3.5" /> Open
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
    </div>
  );
}

function NewIdeas({
  on,
  pending,
  onChange,
}: {
  on: boolean;
  pending: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5 p-[18px]">
      <span className="flex items-center gap-2.5">
        <Switch
          id={id}
          size="xs"
          checked={on}
          disabled={pending}
          onCheckedChange={onChange}
          aria-describedby={`${id}-hint`}
        />
        <Label htmlFor={id}>New ideas</Label>
      </span>
      <p id={`${id}-hint`} className="text-[0.8125rem] text-muted-foreground">
        Off, people still vote and comment.
      </p>
    </div>
  );
}

/** The feedback launcher (apps/widget): the words on it, and the code for the owner's site. */
function SiteButton({
  boardUrl,
  words,
  onWords,
}: {
  boardUrl: string;
  words: string;
  onWords: (words: string) => void;
}) {
  const id = useId();
  const code = launcherSnippet(new URL(boardUrl).origin, words);
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="grid grid-cols-[minmax(0,1fr)] gap-4 p-[18px]"
    >
      <div className="grid gap-1">
        <h2 id={`${id}-heading`} className="text-sm font-semibold">
          Button
        </h2>
        <p className="text-[0.8125rem] text-pretty text-muted-foreground">
          Sits in the corner of your own site and opens your updates and top ideas. A red dot means
          a post the visitor hasn’t seen.
        </p>
      </div>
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
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">Code</span>
          <CopyButton value={code} label="Copy the code for your site" />
        </div>
        <pre
          data-testid="launcher-snippet"
          className="overflow-x-auto rounded-sm border border-border bg-background px-3 py-2.5 font-mono text-xs leading-relaxed"
        >
          <code>{code}</code>
        </pre>
        <p className="text-[0.8125rem] text-muted-foreground">
          Paste it before the closing body tag of your site. New words need the new code.
        </p>
      </div>
    </section>
  );
}
