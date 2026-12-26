"use client";

import { Switch } from "@papertwig/ui/components/switch";
import { cn } from "@papertwig/ui/lib/utils";
import { ExternalLinkIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { SaveIndicator } from "../../../../../(builder)/forms/[formId]/builder/save-indicator";
import type { SaveStatus } from "../../../../../(builder)/forms/[formId]/builder/use-autosave";
import { CopyButton } from "../../../../../copy-button";
import { initialState } from "../../../../../form-state";
import { setCollectionAction } from "../actions";

/** On or off, the page's link, whether changes are saved, and a way to the page itself. */
export function CollectStrip({
  projectId,
  url,
  open,
  status,
}: {
  projectId: string;
  url: string;
  open: boolean;
  status: SaveStatus;
}) {
  const id = useId();
  const [on, setOn] = useState(open);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const turn = (next: boolean) => {
    setOn(next);
    setError(null);
    start(async () => {
      const form = new FormData();
      form.set("projectId", projectId);
      form.set("open", next ? "on" : "off");
      const result = await setCollectionAction(initialState, form).catch(() => null);
      if (result?.status === "done") return;
      setOn(!next);
      setError(result?.message ?? "Could not save. Try again.");
    });
  };
  return (
    <div className="border-b border-border bg-background">
      <div className="flex min-h-12 flex-wrap items-stretch">
        <span className="flex items-center gap-2.5 border-r border-border px-[18px] py-2.5">
          <Switch
            id={id}
            size="xs"
            checked={on}
            disabled={pending}
            onCheckedChange={turn}
            aria-label="Collect testimonials"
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
          <CopyButton value={url} label="Copy link" />
        </span>
        <span className="flex items-center px-[18px] max-md:px-0">
          <SaveIndicator status={status} compact />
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
      {error ? (
        <p role="alert" className="px-[18px] pb-2.5 text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
