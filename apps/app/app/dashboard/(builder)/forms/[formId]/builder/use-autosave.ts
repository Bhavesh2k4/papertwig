"use client";

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveResult } from "../../../../(app)/forms/actions";

export type SaveStatus =
  | { state: "saved" }
  | { state: "pending" }
  | { state: "saving" }
  /** The draft's shape is wrong; the next edit tries again. */
  | { state: "invalid"; message: string }
  /** The network or server failed; retrying. */
  | { state: "offline"; message: string }
  /** Another tab saved first, or the form is gone: autosave stops until reload. */
  | { state: "stopped"; message: string };

type Draft = { name: string; draft: FormDefinition };
type Save = (input: Draft & { id: string; revision: number }) => Promise<SaveResult>;

const DELAY_MS = 800;
const RETRY_MS = [2_000, 5_000, 15_000, 30_000];

/**
 * Saves the latest draft about 800 ms after the last change. One save is in flight at a
 * time; changes made meanwhile go in the next one. Each save carries the revision it was
 * based on, so the server refuses a stale tab instead of overwriting.
 */
export function useAutosave(id: string, revision: number, save: Save) {
  const [status, setStatus] = useState<SaveStatus>({ state: "saved" });
  const [problems, setProblems] = useState<FormProblem[] | null>(null);
  const latest = useRef<Draft | null>(null);
  const rev = useRef(revision);
  const busy = useRef(false);
  const stopped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retries = useRef(0);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const draft = latest.current;
    if (!draft || busy.current || stopped.current) return;
    busy.current = true;
    setStatus({ state: "saving" });
    let result: SaveResult | undefined;
    try {
      result = await save({ id, revision: rev.current, ...draft });
    } catch {
      result = undefined;
    }
    busy.current = false;
    if (!result) {
      const wait = RETRY_MS[Math.min(retries.current, RETRY_MS.length - 1)] ?? 30_000;
      retries.current++;
      setStatus({ state: "offline", message: "Could not save. Trying again…" });
      timer.current = setTimeout(() => void flush(), wait);
      return;
    }
    retries.current = 0;
    if (result.ok) {
      rev.current = result.revision;
      setProblems(result.problems);
      if (latest.current === draft) {
        latest.current = null;
        setStatus({ state: "saved" });
      } else void flush(); // changed while saving
      return;
    }
    if (result.error === "invalid") {
      setProblems(result.problems);
      // Keep `latest` so leaving still warns; the next edit schedules another try.
      setStatus({ state: "invalid", message: "Not saved: fix the problems listed." });
      return;
    }
    stopped.current = true;
    setStatus({ state: "stopped", message: result.message });
  }, [id, save]);

  const change = useCallback(
    (draft: Draft) => {
      latest.current = draft;
      if (stopped.current) return;
      setStatus((s) => (s.state === "saving" ? s : { state: "pending" }));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), DELAY_MS);
    },
    [flush],
  );

  // Warn before leaving with changes that are not saved.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (latest.current === null) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
    };
  }, []);

  /** The last saved revision: what a publish sends once everything is saved. */
  const savedRevision = useCallback(() => rev.current, []);

  return { status, problems, change, flush, savedRevision };
}
