"use client";

import { Button } from "@papertwig/ui/components/button";
import { CheckIcon } from "lucide-react";
import type { SaveStatus } from "./use-autosave";

const TEXT: Record<SaveStatus["state"], string> = {
  saved: "Saved",
  pending: "Unsaved changes",
  saving: "Saving…",
  invalid: "",
  offline: "",
  stopped: "",
};

// Announced politely, so a screen reader hears "Saving…" and "Saved".
export function SaveIndicator({ status, compact }: { status: SaveStatus; compact?: boolean }) {
  const message = "message" in status ? status.message : TEXT[status.state];
  const bad =
    status.state === "invalid" || status.state === "stopped" || status.state === "offline";
  return (
    <div className="flex items-center gap-2">
      <p
        role="status"
        data-state={status.state}
        className={
          bad
            ? "text-sm font-semibold text-destructive"
            : compact
              ? "inline-flex items-center gap-1.5 text-xs text-subtle-foreground max-md:sr-only"
              : "text-sm text-muted-foreground"
        }
      >
        {compact && status.state === "saved" ? (
          <CheckIcon aria-hidden className="size-3.5" />
        ) : null}
        {message}
      </p>
      {status.state === "stopped" ? (
        <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
          Reload
        </Button>
      ) : null}
    </div>
  );
}
