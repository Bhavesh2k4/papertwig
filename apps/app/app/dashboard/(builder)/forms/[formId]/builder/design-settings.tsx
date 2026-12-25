"use client";

import type { FormDefinition } from "@papertwig/core";
import { type FormLook, sameLook, THEME_PRESETS } from "@papertwig/core/form-look";
import { FORM_FONTS } from "@papertwig/core/form-theme";
import type { PlanKey } from "@papertwig/core/plans";
import { themeStyleOf } from "@papertwig/ui/form-theme";
import { cn } from "@papertwig/ui/lib/utils";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Edit } from "./builder";
import { BackgroundPart, backgroundKind } from "./design-background";
import {
  AnswersPart,
  ButtonsPart,
  type Design,
  drawn,
  LayoutPart,
  MotionPart,
  TextPart,
  useDesign,
} from "./design-parts";
import { pictureUrl, useBuilderFiles } from "./files";
import { Themes, useSavedThemes } from "./saved-themes";

const PARTS = [
  ["theme", "Theme", Themes],
  ["background", "Background", BackgroundPart],
  ["text", "Text", TextPart],
  ["answers", "Answers", AnswersPart],
  ["buttons", "Buttons", ButtonsPart],
  ["layout", "Layout", LayoutPart],
  ["motion", "Motion", MotionPart],
] as const;
type Part = (typeof PARTS)[number][0];

const themeName = ({ theme }: Design, saved: readonly { name: string; look: FormLook }[]) =>
  sameLook(theme, {})
    ? "Default"
    : ([...saved, ...THEME_PRESETS].find((p) => sameLook(theme, p.look))?.name ?? "Your own");

const dot = "size-5 rounded-full border border-border";

/** What a part is set to now, at the end of its row. */
function Now({ part, design }: { part: Part; design: Design }): ReactNode {
  const { theme } = design;
  const files = useBuilderFiles();
  const saved = useSavedThemes();
  const font = (key = theme.font) => FORM_FONTS[key ?? "inter"];
  switch (part) {
    case "theme":
      return themeName(design, saved.themes);
    case "background":
      return theme.picture ? (
        <img
          crossOrigin="anonymous"
          src={pictureUrl(files, theme.picture.imageId)}
          alt="Yours"
          className="h-5 w-8 rounded-[3px] object-cover"
        />
      ) : (
        <span
          className={dot}
          style={{
            background: `linear-gradient(${drawn(theme, "background")}, ${
              backgroundKind(theme) === "gradient"
                ? drawn(theme, "gradient")
                : drawn(theme, "background")
            })`,
          }}
        />
      );
    case "text":
      return (
        <span style={{ fontFamily: font(theme.headingFont ?? theme.font).family }}>
          {font(theme.headingFont ?? theme.font).name}
        </span>
      );
    case "answers":
      return theme.answers === "box" ? "Box" : "Line";
    case "buttons":
      return (
        <span style={themeStyleOf(theme)} className="customer-look rounded-sm bg-card p-1">
          <span
            className={cn(
              "block rounded-md border px-2 py-0.5 text-[0.6875rem] leading-none font-semibold",
              theme.buttonStyle === "outline"
                ? "border-button-ink text-button-ink"
                : "border-transparent bg-primary text-primary-foreground",
            )}
          >
            OK
          </span>
        </span>
      );
    case "layout":
      return `${theme.align === "centre" ? "Centre" : "Left"}, ${theme.corners ?? "soft"}`;
    case "motion":
      return { none: "None", fade: "Fade", slide: "Slide" }[theme.motion ?? "none"];
  }
}

/**
 * The Build tab's Design panel (Phase 5 slice 6, made over in Phase 10): a short list of what
 * there is and what it is set to, each row opening its own page (design-parts.tsx). Saved with
 * the draft and live from the next publish, like the questions; the preview shows it now.
 */
export function DesignSettings({
  draft,
  edit,
  plan,
}: {
  draft: FormDefinition;
  edit: Edit;
  plan: PlanKey;
}) {
  const design = useDesign(draft, edit, plan);
  const [open, setOpen] = useState<Part | null>(null);
  const left = useRef<Part | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Focus follows into the page, and back to the row it came from.
  useEffect(() => {
    const at = open ? "[data-back]" : left.current && `[data-row="${left.current}"]`;
    if (at) box.current?.querySelector<HTMLElement>(at)?.focus();
    left.current = open;
  }, [open]);
  const part = PARTS.find(([key]) => key === open);
  if (part) {
    const [key, name, Body] = part;
    return (
      <div ref={box} key={key} className="-mt-3">
        <button
          type="button"
          data-back
          onClick={() => setOpen(null)}
          className="flex h-12 w-full items-center gap-1.5 border-b border-border px-3 text-left text-sm font-semibold outline-none hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <ChevronLeftIcon aria-hidden className="size-4" />
          <span className="sr-only">Back to Design from </span>
          {name}
        </button>
        <div className="grid gap-1.5 p-4 animate-in fade-in slide-in-from-right-2 duration-200 motion-reduce:animate-none">
          <Body design={design} />
        </div>
      </div>
    );
  }
  return (
    <div ref={box} className="-mt-3">
      {PARTS.map(([key, name]) => (
        <button
          key={key}
          type="button"
          data-row={key}
          onClick={() => setOpen(key)}
          className="flex h-13 w-full items-center gap-2 border-b border-border px-4 text-left text-sm outline-none hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <span className="font-medium">{name}</span>
          <span className="ml-auto flex min-w-0 items-center text-[0.8125rem] text-muted-foreground">
            <Now part={key} design={design} />
          </span>
          <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </button>
      ))}
    </div>
  );
}
