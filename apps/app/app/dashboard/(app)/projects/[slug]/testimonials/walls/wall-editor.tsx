"use client";

import { THEME_PRESETS } from "@papertwig/core/form-look";
import {
  LAYOUT_NAMES,
  WALL_LAYOUTS,
  type WallChoice,
  type WallDraft,
  type WallInput,
  wallProblems,
} from "@papertwig/core/testimonial-wall";
import { Input } from "@papertwig/ui/components/input";
import { useId, useState } from "react";
import { ThemeTile } from "../../../../../(builder)/forms/[formId]/builder/design-controls";
import { SettingRow } from "../../../../../(builder)/forms/[formId]/builder/setting-row";
import type { FormState } from "../../../../../form-state";
import { useSaveLast } from "../use-save-last";
import { saveWallAction } from "./wall-actions";
import { DeleteWall, WallAddress } from "./wall-parts";
import { WallPicture } from "./wall-picture";
import { WallPreview } from "./wall-preview";
import { WallStrip } from "./wall-strip";
import { WhichTestimonials } from "./wall-which";

const LOOKS = [{ key: "plain", name: "Default", look: {} }, ...THEME_PRESETS];

export type WallEditorProps = {
  project: { id: string; slug: string; name: string };
  wallsHref: string;
  /** The project's pages host. */
  origin: string;
  wall: Omit<WallInput, "theme"> & { id: string; theme: string };
  choices: WallChoice[];
  tags: string[];
  views: number;
  badge: boolean;
};

/**
 * A wall's settings, with the wall itself beside them (owner's pick, 2026-12-26). Everything
 * but the address saves by itself; a draft that cannot be saved leaves the public wall as it was.
 */
export function WallEditor({
  project,
  wallsHref,
  origin,
  wall,
  choices,
  tags,
  views,
  badge,
}: WallEditorProps) {
  const id = useId();
  const [draft, setDraft] = useState<WallDraft>(() => ({
    name: wall.name,
    layout: wall.layout,
    pick: wall.pick,
    tags: wall.tags,
    minRating: wall.minRating,
    picked: wall.picked,
    theme: LOOKS.some((l) => l.key === wall.theme) ? (wall.theme as WallDraft["theme"]) : "plain",
    sites: wall.sites.join("\n"),
  }));
  const problems = wallProblems(draft);
  const { status, save } = useSaveLast<WallDraft>(async (next): Promise<FormState> => {
    const wrong = wallProblems(next);
    if (wrong.sites) return { status: "error", message: "Not saved. Check Embed." };
    if (Object.keys(wrong).length > 0) return { status: "error", message: "Not saved" };
    return saveWallAction({ projectId: project.id, wallId: wall.id, wall: next });
  });
  const change = (part: Partial<WallDraft>) => {
    const next = { ...draft, ...part };
    setDraft(next);
    save(next);
  };
  return (
    <div className="overflow-clip rounded-sm border border-border bg-card">
      <WallStrip
        wallsHref={wallsHref}
        openHref={`${wallsHref}/${wall.id}/open`}
        origin={origin}
        slug={wall.slug}
        status={status}
        sites={draft.sites}
        sitesProblem={status.state === "invalid" ? problems.sites : undefined}
        onSites={(sites) => change({ sites })}
      />
      <div className="grid lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="min-w-0 border-border lg:border-r">
          <SettingRow
            label="Name"
            htmlFor={`${id}-name`}
            note="Only your team sees it."
            noteId={`${id}-name-note`}
          >
            <div className="grid gap-1.5">
              <Input
                id={`${id}-name`}
                value={draft.name}
                maxLength={60}
                onChange={(e) => change({ name: e.currentTarget.value })}
                aria-invalid={problems.name ? true : undefined}
                aria-describedby={`${id}-name-note${problems.name ? ` ${id}-name-error` : ""}`}
              />
              {problems.name ? (
                <p id={`${id}-name-error`} className="text-[0.8125rem] text-destructive">
                  {problems.name}
                </p>
              ) : null}
            </div>
          </SettingRow>
          <SettingRow label="Show">
            <WhichTestimonials
              draft={draft}
              change={change}
              choices={choices}
              tags={tags}
              problem={problems.tags ?? problems.picked}
            />
          </SettingRow>
          <SettingRow label="Layout">
            <fieldset className="m-0 grid grid-cols-3 gap-2.5 border-0 p-0">
              <legend className="sr-only">Layout</legend>
              {WALL_LAYOUTS.map((l) => (
                <label key={l} className="relative grid cursor-pointer gap-1">
                  <input
                    type="radio"
                    name={`${id}-layout`}
                    checked={draft.layout === l}
                    onChange={() => change({ layout: l })}
                    className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
                  />
                  <WallPicture
                    layout={l}
                    theme="plain"
                    className="h-18 rounded-sm border border-border peer-checked:border-foreground peer-checked:ring-1 peer-checked:ring-foreground peer-hover:border-input peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
                  />
                  <span className="text-xs">{l === "single" ? "Single" : LAYOUT_NAMES[l]}</span>
                </label>
              ))}
            </fieldset>
          </SettingRow>
          <SettingRow label="Look">
            <fieldset className="m-0 grid grid-cols-3 gap-2.5 border-0 p-0">
              <legend className="sr-only">Look</legend>
              {LOOKS.map((p) => (
                <ThemeTile
                  key={p.key}
                  name={`${id}-look`}
                  label={p.name}
                  look={p.look}
                  checked={draft.theme === p.key}
                  onPick={() => change({ theme: p.key as WallDraft["theme"] })}
                />
              ))}
            </fieldset>
          </SettingRow>
          <WallAddress projectId={project.id} wallId={wall.id} slug={wall.slug} />
          <DeleteWall projectId={project.id} projectSlug={project.slug} wallId={wall.id} />
        </div>
        <WallPreview
          draft={draft}
          choices={choices}
          projectName={project.name}
          views={views}
          badge={badge}
        />
      </div>
    </div>
  );
}
