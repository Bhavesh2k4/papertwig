"use client";

import { type CommentReportResponse, REPORT_ERRORS } from "@papertwig/core/comment";
import { useEffect, useState } from "react";

// "Report" beside a comment (Phase 7 slice 4b): tells the board's owner, who sees the count
// in the dashboard and decides; nothing changes on the page. Posts to
// /feedback/comment/report (lib/comment-report.ts). This browser remembers what it reported,
// so the button stays "Reported" and isn't sent twice; only a hint, as a count is harmless.

const KEY = "papertwig.reported";
const KEEP = 200;

function reported(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function remember(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...reported(), id].slice(-KEEP)));
  } catch {
    // Storage off or full: the button just shows "Report" again after a reload.
  }
}

export function ReportButton({ commentId, author }: { commentId: string; author: string }) {
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (reported().includes(commentId)) setState("done");
  }, [commentId]);

  if (state === "done") {
    return (
      <span role="status" className="ms-auto text-xs text-muted-foreground">
        Reported. Thanks.
      </span>
    );
  }
  async function send() {
    setState("sending");
    setError(null);
    try {
      const res = await fetch("/feedback/comment/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ commentId }),
      });
      const body = (await res.json()) as CommentReportResponse;
      if (body.ok) {
        remember(commentId);
        setState("done");
        return;
      }
      setError(body.message);
    } catch {
      setError(REPORT_ERRORS.failed);
    }
    setState("idle");
  }
  return (
    <span className="ms-auto flex items-baseline gap-2">
      {error ? (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      ) : null}
      <button
        type="button"
        onClick={send}
        disabled={state === "sending"}
        aria-label={`Report comment from ${author}`}
        className="rounded-sm text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      >
        Report
      </button>
    </span>
  );
}
