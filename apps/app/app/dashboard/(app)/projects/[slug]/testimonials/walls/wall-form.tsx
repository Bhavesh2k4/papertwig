"use client";

import { THEME_PRESETS } from "@papertwig/core/form-theme";
import { suggestProjectSlug } from "@papertwig/core/project-rules";
import {
  LAYOUT_NAMES,
  WALL_LAYOUTS,
  WALL_SLUG_MAX,
  type WallLayout,
  type WallPick,
} from "@papertwig/core/testimonial-wall";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { useActionState, useId, useState } from "react";
import { FormError } from "../../../../../form-error";
import { NativeSelect } from "../../../../forms/native-select";
import { saveWallAction } from "./wall-actions";
import { type Choice, FieldError, HandPicked } from "./wall-parts";
import { initialWallState } from "./wall-state";

// A testimonial wall's settings (Phase 8 slice 7): its name (only the team sees it), address,
// layout, look, which approved testimonials it shows and the sites that may embed it. Every
// field is controlled, so an error keeps what was typed.

export type EditedWall = {
  id: string;
  name: string;
  slug: string;
  layout: WallLayout;
  pick: WallPick;
  tags: string[];
  minRating: number | null;
  picked: string[];
  theme: string;
  sites: string[];
};

const LAYOUT_HINTS: Record<WallLayout, string> = {
  masonry: "Cards in columns: one on a phone, up to three on a wide screen.",
  carousel: "One row with Previous and Next buttons. It never moves by itself.",
  single: "One testimonial: the newest of its choice.",
};

const PICKS: { value: WallPick; label: string }[] = [
  { value: "all", label: "All approved testimonials" },
  { value: "filter", label: "By tag or rating" },
  { value: "hand", label: "Picked by hand" },
];

const RATINGS = [
  { value: "", label: "Any rating" },
  { value: "5", label: "5 stars" },
  { value: "4", label: "4+ stars" },
  { value: "3", label: "3+ stars" },
  { value: "2", label: "2+ stars" },
] as const;

const RADIO = "mt-0.5 size-4 shrink-0 accent-foreground";

export function WallForm({
  projectId,
  projectSlug,
  wallsUrl,
  wall,
  justSaved,
  choices,
  tags: projectTags,
}: {
  projectId: string;
  projectSlug: string;
  /** `<pages host>/testimonials/`, shown before the address. */
  wallsUrl: string;
  wall: EditedWall | null;
  justSaved: boolean;
  choices: Choice[];
  /** The project's tags, offered for a filter. */
  tags: string[];
}) {
  const id = useId();
  const [state, action, pending] = useActionState(saveWallAction, initialWallState);
  const [name, setName] = useState(wall?.name ?? "");
  const [slug, setSlug] = useState(wall?.slug ?? "");
  const [slugTyped, setSlugTyped] = useState(wall !== null);
  const [layout, setLayout] = useState<WallLayout>(wall?.layout ?? "masonry");
  const [pick, setPick] = useState<WallPick>(wall?.pick ?? "all");
  const [tags, setTags] = useState(wall?.tags.join(", ") ?? "");
  const [minRating, setMinRating] = useState(wall?.minRating ? String(wall.minRating) : "");
  const [picked, setPicked] = useState<string[]>(wall?.picked ?? []);
  const [theme, setTheme] = useState(wall?.theme ?? "plain");
  const [sites, setSites] = useState(wall?.sites.join("\n") ?? "");
  const fields = state.fields;
  const saved = state.status === "done" || (justSaved && state.status === "idle");
  const described = (key: string, error: string | undefined, hint = true) =>
    [hint ? `${id}-${key}-hint` : "", error ? `${id}-${key}-error` : ""]
      .filter(Boolean)
      .join(" ") || undefined;

  const addTag = (t: string) => {
    const now = tags
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    if (!now.includes(t)) setTags([...now, t].join(", "));
  };

  return (
    <form action={action} className="grid gap-6" noValidate>
      <FormError message={state.message} />
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="projectSlug" value={projectSlug} />
      {wall ? <input type="hidden" name="wallId" value={wall.id} /> : null}

      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugTyped) setSlug(suggestProjectSlug(e.target.value).slice(0, WALL_SLUG_MAX));
          }}
          maxLength={60}
          required
          aria-invalid={fields?.name ? true : undefined}
          aria-describedby={described("name", fields?.name)}
        />
        <p id={`${id}-name-hint`} className="text-xs text-muted-foreground">
          Only your team sees this, such as "Home page" or "Pricing".
        </p>
        <FieldError id={`${id}-name-error`} error={fields?.name} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${id}-slug`}>Address</Label>
        <Input
          id={`${id}-slug`}
          name="slug"
          value={slug}
          onChange={(e) => {
            setSlug(e.target.value);
            setSlugTyped(true);
          }}
          maxLength={WALL_SLUG_MAX}
          required
          className="font-mono"
          aria-invalid={fields?.slug ? true : undefined}
          aria-describedby={described("slug", fields?.slug)}
        />
        <p id={`${id}-slug-hint`} className="text-xs text-muted-foreground">
          <span className="font-mono break-all">
            {wallsUrl}
            {slug || "…"}
          </span>{" "}
          Lower-case letters, numbers and hyphens.
          {wall ? " Changing it moves the wall: the old address stops working." : ""}
        </p>
        <FieldError id={`${id}-slug-error`} error={fields?.slug} />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Layout</legend>
        <div className="grid gap-1 sm:grid-cols-3 sm:gap-3">
          {WALL_LAYOUTS.map((l) => (
            <label
              key={l}
              className="flex min-h-11 cursor-pointer gap-2.5 rounded-lg border border-border p-3 text-sm has-checked:border-foreground has-checked:bg-muted/60"
            >
              <input
                type="radio"
                name="layout"
                value={l}
                checked={layout === l}
                onChange={() => setLayout(l)}
                className={RADIO}
              />
              <span className="grid gap-0.5">
                <span className="font-medium">{LAYOUT_NAMES[l]}</span>
                <span className="text-muted-foreground">{LAYOUT_HINTS[l]}</span>
              </span>
            </label>
          ))}
        </div>
        <FieldError id={`${id}-layout-error`} error={fields?.layout} />
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor={`${id}-theme`}>Look</Label>
        <NativeSelect
          id={`${id}-theme`}
          name="theme"
          value={theme}
          onChange={(e) => setTheme(e.target.value)}
          className="sm:max-w-xs"
          aria-describedby={described("theme", fields?.theme)}
        >
          <option value="plain">Plain</option>
          {THEME_PRESETS.map((p) => (
            <option key={p.key} value={p.key}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <p id={`${id}-theme-hint`} className="text-xs text-muted-foreground">
          The same looks as forms. Text stays readable on each.
        </p>
        <FieldError id={`${id}-theme-error`} error={fields?.theme} />
      </div>

      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-medium">Which testimonials</legend>
        <div className="grid gap-1">
          {PICKS.map((p) => (
            <label
              key={p.value}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"
            >
              <input
                type="radio"
                name="pick"
                value={p.value}
                checked={pick === p.value}
                onChange={() => setPick(p.value)}
                className={RADIO.replace("mt-0.5 ", "")}
              />
              {p.label}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Only approved testimonials are ever shown, newest first. Social posts have no rating, so a
          minimum rating leaves them out.
        </p>
        <FieldError id={`${id}-pick-error`} error={fields?.pick} />

        {pick === "filter" ? (
          <div className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-[1fr_auto]">
            <div className="grid content-start gap-2">
              <Label htmlFor={`${id}-tags`}>Any of these tags</Label>
              <Input
                id={`${id}-tags`}
                name="tags"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                maxLength={400}
                placeholder="pricing, onboarding"
                aria-invalid={fields?.tags ? true : undefined}
                aria-describedby={described("tags", fields?.tags)}
              />
              <p id={`${id}-tags-hint`} className="text-xs text-muted-foreground">
                Commas between tags. Left empty, every tag.
              </p>
              {projectTags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {projectTags.slice(0, 20).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => addTag(t)}
                      className="min-h-8 rounded-md border border-border px-2 text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
                    >
                      <span className="sr-only">Add tag </span>
                      {t}
                    </button>
                  ))}
                </div>
              ) : null}
              <FieldError id={`${id}-tags-error`} error={fields?.tags} />
            </div>
            <div className="grid content-start gap-2">
              <Label htmlFor={`${id}-rating`}>Minimum rating</Label>
              <NativeSelect
                id={`${id}-rating`}
                name="minRating"
                value={minRating}
                onChange={(e) => setMinRating(e.target.value)}
              >
                {RATINGS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
        ) : (
          <>
            <input type="hidden" name="tags" value={tags} />
            <input type="hidden" name="minRating" value={minRating} />
          </>
        )}

        {pick === "hand" ? (
          <HandPicked
            id={id}
            choices={choices}
            picked={picked}
            setPicked={setPicked}
            error={fields?.picked}
          />
        ) : null}
        {picked.map((p) => (
          <input key={p} type="hidden" name="picked" value={p} />
        ))}
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor={`${id}-sites`}>Sites that may embed it</Label>
        <Textarea
          id={`${id}-sites`}
          name="sites"
          value={sites}
          onChange={(e) => setSites(e.target.value)}
          rows={3}
          maxLength={5000}
          placeholder={"example.com\n*.example.com"}
          className="font-mono text-[0.8125rem] sm:max-w-md"
          aria-invalid={fields?.sites ? true : undefined}
          aria-describedby={described("sites", fields?.sites)}
        />
        <p id={`${id}-sites-hint`} className="text-xs text-muted-foreground">
          One site a line. Left empty, any site may embed it.
        </p>
        <FieldError id={`${id}-sites-error`} error={fields?.sites} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : wall ? "Save wall" : "Create wall"}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {saved && !pending ? "Saved. The wall updates within a minute." : ""}
        </p>
      </div>
    </form>
  );
}
