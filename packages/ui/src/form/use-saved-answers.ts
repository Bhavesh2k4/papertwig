import type { FormDefinition } from "@papertwig/core";
import { useEffect, useRef, useState } from "react";
import type { SavedAnswers } from "./types";

/** Files and signatures are only ids of uploads the server may have cleared by then. */
const NOT_KEPT = new Set(["file_upload", "signature"]);

/**
 * Keeps unfinished answers with `saved` after each change, once the visitor has answered
 * something, and hands them back when the form opens again. After the first render, which has to
 * match the server's.
 */
export function useSavedAnswers(
  saved: SavedAnswers | undefined,
  def: FormDefinition,
  now: { raw: Record<string, unknown>; page: number; sent: boolean },
  onFound: (kept: { answers: Record<string, unknown>; page: number }) => void,
) {
  const [found, setFound] = useState(false);
  const touched = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the form opens
  useEffect(() => {
    const kept = saved?.load();
    if (!kept) return;
    touched.current = true;
    setFound(true);
    onFound(kept);
  }, []);
  const { raw, page, sent } = now;
  useEffect(() => {
    if (!saved || !touched.current) return;
    if (sent) return saved.clear();
    const left = new Set(def.questions.filter((q) => NOT_KEPT.has(q.type)).map((q) => q.id));
    const answers = Object.fromEntries(Object.entries(raw).filter(([id]) => !left.has(id)));
    saved.save({ answers, page });
  }, [saved, def, raw, page, sent]);
  return {
    /** Answers from an earlier visit are on the page. */
    found,
    touch: () => {
      touched.current = true;
    },
    /** The visitor starts over, or has seen the note. */
    forget: () => {
      touched.current = false;
      setFound(false);
      saved?.clear();
    },
    seen: () => setFound(false),
  };
}
