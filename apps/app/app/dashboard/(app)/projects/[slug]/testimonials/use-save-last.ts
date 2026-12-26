"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveStatus } from "../../../../(builder)/forms/[formId]/builder/use-autosave";
import type { FormState } from "../../../../form-state";

const DELAY_MS = 800;
const RETRY_MS = 5_000;

/**
 * Saves a value about 800 ms after its last change, one save at a time, as the form builder
 * does; the last one to save wins, so there is no revision to keep. An error is not tried
 * again until the next change.
 */
export function useSaveLast<T extends object>(send: (value: T) => Promise<FormState>) {
  const [status, setStatus] = useState<SaveStatus>({ state: "saved" });
  const latest = useRef<T | null>(null);
  const sender = useRef(send);
  sender.current = send;
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(async () => {
    const value = latest.current;
    if (!value || busy.current) return;
    busy.current = true;
    setStatus({ state: "saving" });
    const result = await sender.current(value).catch(() => null);
    busy.current = false;
    if (result && latest.current !== value) return void flush(); // changed while saving
    if (result?.status === "error") {
      setStatus({ state: "invalid", message: result.message ?? "Not saved." });
      return;
    }
    if (!result) {
      setStatus({ state: "offline", message: "Could not save. Trying again…" });
      timer.current = setTimeout(() => void flush(), RETRY_MS);
      return;
    }
    latest.current = null;
    setStatus({ state: "saved" });
  }, []);

  const save = useCallback(
    (value: T) => {
      latest.current = value;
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
