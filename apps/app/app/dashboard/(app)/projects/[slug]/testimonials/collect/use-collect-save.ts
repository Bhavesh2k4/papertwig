"use client";

import type { CollectPage } from "@papertwig/core/testimonial-collect";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveStatus } from "../../../../../(builder)/forms/[formId]/builder/use-autosave";
import { saveCollectPageAction } from "../actions";

const DELAY_MS = 800;
const RETRY_MS = 5_000;

/**
 * Saves the page about 800 ms after its last change, one save at a time, as the form builder
 * does; the last one to save wins, so there is no revision to keep.
 */
export function useCollectSave(projectId: string) {
  const [status, setStatus] = useState<SaveStatus>({ state: "saved" });
  const latest = useRef<CollectPage | null>(null);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(async () => {
    const page = latest.current;
    if (!page || busy.current) return;
    busy.current = true;
    setStatus({ state: "saving" });
    const result = await saveCollectPageAction({ projectId, page }).catch(() => null);
    busy.current = false;
    if (result?.status === "error") {
      setStatus({ state: "invalid", message: result.message ?? "Not saved." });
      return;
    }
    if (!result) {
      setStatus({ state: "offline", message: "Could not save. Trying again…" });
      timer.current = setTimeout(() => void flush(), RETRY_MS);
      return;
    }
    if (latest.current !== page) return void flush(); // changed while saving
    latest.current = null;
    setStatus({ state: "saved" });
  }, [projectId]);

  const save = useCallback(
    (page: CollectPage) => {
      latest.current = page;
      setStatus((s) => (s.state === "saving" ? s : { state: "pending" }));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), DELAY_MS);
    },
    [flush],
  );

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (latest.current !== null) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      // To another tab of the dashboard: what is still waiting is saved now.
      clearTimeout(timer.current);
      void flush();
    };
  }, [flush]);

  return { status, save };
}
