"use client";

// The workspace's own themes (Phase 10): saved from one form, picked on another. Saved and deleted
// at once, not with the draft; a form keeps its look when the theme it came from is deleted.

import {
  type FormLook,
  lookOf,
  sameLook,
  THEME_NAME_CHARS,
  THEME_PRESETS,
} from "@papertwig/core/form-look";
import type { FormTheme } from "@papertwig/core/form-theme";
import type { SavedTheme } from "@papertwig/db/form-theme";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { XIcon } from "lucide-react";
import { createContext, type FormEvent, type ReactNode, useContext, useId, useState } from "react";
import { deleteThemeAction, saveThemeAction } from "../actions";
import { ThemeTile } from "./design-controls";
import type { Design } from "./design-parts";

type Saved = {
  themes: readonly SavedTheme[];
  /** What went wrong, or null. */
  save: (name: string, look: FormLook) => Promise<string | null>;
  remove: (id: string) => Promise<string | null>;
};
const FAILED = "That did not work. Check your connection and try again.";
const SavedContext = createContext<Saved>({
  themes: [],
  save: async () => FAILED,
  remove: async () => FAILED,
});
export const useSavedThemes = () => useContext(SavedContext);

export function SavedThemes({
  initial,
  children,
}: {
  initial: readonly SavedTheme[];
  children: ReactNode;
}) {
  const [themes, setThemes] = useState(initial);
  const save: Saved["save"] = async (name, look) => {
    const r = await saveThemeAction({ name, look }).catch(() => null);
    if (!r?.ok) return r?.message ?? FAILED;
    setThemes((t) => [...t, r.theme]);
    return null;
  };
  const remove: Saved["remove"] = async (id) => {
    if (!(await deleteThemeAction(id).catch(() => false))) return FAILED;
    setThemes((t) => t.filter((x) => x.id !== id));
    return null;
  };
  return <SavedContext value={{ themes, save, remove }}>{children}</SavedContext>;
}

/** Names the form's look and keeps it. Shown while the look is not one of the themes. */
function SaveTheme({ look }: { look: FormLook }) {
  const { save } = useSavedThemes();
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (name === null)
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => setName("")}>
        Save as theme
      </Button>
    );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    // Only the look: a theme never carries the logo or a picture.
    setProblem((await save(name.trim(), lookOf(look))) ?? "");
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="grid gap-1.5">
      <span className="flex gap-2">
        <Input
          aria-label="Theme name"
          placeholder="Theme name"
          value={name}
          maxLength={THEME_NAME_CHARS}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setName(null);
          }}
          className="h-8 min-w-0 flex-1 rounded-sm px-2.5 text-[0.8125rem] md:text-[0.8125rem]"
        />
        <Button type="submit" size="sm" disabled={busy || !name.trim()}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </span>
      <p role="alert" className="text-xs text-destructive empty:hidden">
        {problem}
      </p>
    </form>
  );
}

/** The Theme page: the workspace's own, then the ready-made. */
export function Themes({ design: { theme, set } }: { design: Design }) {
  const id = useId();
  const saved = useSavedThemes();
  const [problem, setProblem] = useState("");
  const own = saved.themes.some((t) => sameLook(theme, t.look));
  const readyMade = [{ key: "default", name: "Default", look: {} as FormTheme }, ...THEME_PRESETS];
  const known = own || readyMade.some((p) => sameLook(theme, p.look));
  const tile = (p: { name: string; look: FormTheme }) => (
    <ThemeTile
      name={id}
      label={p.name}
      look={p.look}
      checked={sameLook(theme, p.look)}
      onPick={() => set(lookOf(p.look))}
    />
  );
  return (
    <div className="grid gap-3">
      <fieldset className="m-0 grid grid-cols-3 gap-x-2 gap-y-2.5 border-0 p-0">
        <legend className="sr-only">Theme</legend>
        {saved.themes.map((t) => (
          <div key={t.id} className="group/saved relative">
            {tile(t)}
            <button
              type="button"
              aria-label={`Delete theme ${t.name}`}
              title="Delete theme"
              onClick={async () => setProblem((await saved.remove(t.id)) ?? "")}
              className="absolute top-1 right-1 grid size-6 place-items-center rounded-sm border border-border bg-card opacity-0 outline-none group-hover/saved:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-8 pointer-coarse:opacity-100"
            >
              <XIcon aria-hidden className="size-3.5" />
            </button>
          </div>
        ))}
        {readyMade.map((p) => (
          <div key={p.key}>{tile(p)}</div>
        ))}
      </fieldset>
      <p role="alert" className="text-xs text-destructive empty:hidden">
        {problem}
      </p>
      {known ? null : <SaveTheme look={theme} />}
    </div>
  );
}
