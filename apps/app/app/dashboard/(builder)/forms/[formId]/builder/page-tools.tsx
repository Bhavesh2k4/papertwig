"use client";

// What the builder draws on the page itself (Phase 10): the logo in its corner, the page's
// picture and how it sits. Shown while the pointer is on the page or a key reaches them, always
// on a touch screen. They stand inside the customer's form, so `ours` takes back the app's look.

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import { type PagePicture, pictureOf, setPicture } from "@papertwig/core/form-picture";
import { PICTURE_LAYOUTS, type PictureLayout } from "@papertwig/core/form-rules";
import { leastFade, WALLPAPER_FADE } from "@papertwig/core/form-theme";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { Button } from "@papertwig/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import type { PageTools } from "@papertwig/ui/form";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon, ChevronDownIcon, ImagePlusIcon, PlusIcon } from "lucide-react";
import type { PointerEvent, ReactNode } from "react";
import type { Edit, Selection } from "./builder";
import { usePicture } from "./picture-slot";
import { UpgradeTag } from "./upgrade-tag";

const NAMES: Record<PictureLayout, string> = {
  stack: "Stack",
  cover: "Cover",
  split: "Split",
  float: "Float",
  wallpaper: "Wallpaper",
};

/** On the page's edges and corners. Its `group/page` is the page's frame (preview.tsx). */
export const onHover =
  "opacity-0 transition-opacity duration-150 group-hover/page:opacity-100 has-focus-visible:opacity-100 has-aria-expanded:opacity-100 has-data-busy:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none";
const ours = "customer-look app-look font-sans text-foreground";
const dashed =
  "inline-flex h-9 items-center gap-2 rounded-sm border border-dashed border-input bg-card px-3 text-[0.8125rem] font-medium outline-none hover:border-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 pointer-coarse:h-11";
const item = "h-8 px-2.5 text-[0.8125rem] pointer-coarse:h-11";

type Picked = ReturnType<typeof usePicture>;

/** The file field, and what an upload is doing: seen when it failed, always announced. */
function Uploading({ file }: { file: Picked }) {
  return (
    <>
      {file.fileInput}
      <span
        role="status"
        data-busy={file.busy || file.message ? "" : undefined}
        className={
          file.message && !file.busy
            ? "rounded-sm border border-destructive bg-card px-2 py-1 text-xs text-destructive"
            : "sr-only"
        }
      >
        {file.busy ? "Uploading picture" : file.message}
      </span>
    </>
  );
}

/** The buttons for a picture that is there, in one bar. */
function Bar({ children }: { children: ReactNode }) {
  return (
    <span className="flex flex-wrap items-center rounded-sm border border-border bg-card p-0.5 shadow-float">
      {children}
    </span>
  );
}

function BarButton({
  destructive,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "variant" | "size" | "type"> & {
  destructive?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn(item, destructive && "text-destructive hover:text-destructive")}
      {...props}
    />
  );
}

function LogoTools({
  logoId,
  paid,
  set,
}: {
  logoId?: string;
  /** The plan has logos. Without it, one that is there can only be taken off. */
  paid: boolean;
  set: (id: string | undefined) => void;
}) {
  const file = usePicture(set);
  const pick = () => file.input.current?.click();
  return (
    <div className={cn(ours, onHover, "flex flex-wrap items-center gap-2")}>
      {logoId ? (
        <Bar>
          {paid ? (
            <BarButton aria-label="Change logo" disabled={file.busy} onClick={pick}>
              {file.busy ? "Uploading…" : "Change"}
            </BarButton>
          ) : null}
          <BarButton destructive aria-label="Remove logo" onClick={() => set(undefined)}>
            Remove
          </BarButton>
        </Bar>
      ) : !paid ? (
        <span className={dashed}>
          <PlusIcon aria-hidden className="size-4" /> Add logo <UpgradeTag feature="logo" />
        </span>
      ) : (
        <button type="button" className={dashed} disabled={file.busy} onClick={pick}>
          <PlusIcon aria-hidden className="size-4" /> {file.busy ? "Uploading…" : "Add logo"}
        </button>
      )}
      <Uploading file={file} />
    </div>
  );
}

/** Changes the page's picture as it is in the latest draft, so quick edits never undo each other. */
type Change = (to: (now: PagePicture | undefined) => PagePicture | undefined) => void;

/** The page's top right corner; on a narrow page, under the logo and its buttons. */
const corner = (logo: boolean) => cn("right-4", logo ? "top-18 @min-[640px]:top-4" : "top-4");

function AddPicture({ change, logo }: { change: Change; logo: boolean }) {
  const file = usePicture((imageId) => change(() => ({ imageId, layout: "cover" })));
  return (
    <div
      className={cn(
        ours,
        onHover,
        "absolute z-10 flex max-w-[50%] flex-col items-end gap-2",
        corner(logo),
      )}
    >
      <button
        type="button"
        className={dashed}
        disabled={file.busy}
        onClick={() => file.input.current?.click()}
      >
        <ImagePlusIcon aria-hidden className="size-4" />
        {file.busy ? "Uploading…" : "Add image"}
      </button>
      <Uploading file={file} />
    </div>
  );
}

function PictureTools({
  picture: p,
  change,
  placed,
  logo,
  least,
}: {
  picture: PagePicture;
  change: Change;
  /** The page is one question or an ending, so the picture's layout shows. */
  placed: boolean;
  logo: boolean;
  /** The least transparent a wallpaper can be. */
  least: number;
}) {
  // Another picture keeps the layout; what stays in sight goes back to the middle.
  const file = usePicture((imageId) =>
    change((now) => ({ layout: "cover", ...now, imageId, x: undefined, y: undefined })),
  );
  const patch = (to: Partial<PagePicture>) => change((now) => now && { ...now, ...to });
  const wall = placed && p.layout === "wallpaper";
  const right = p.side === "right";
  return (
    <div className={cn(ours, "pointer-events-none absolute inset-0 z-10")}>
      <div
        className={cn(
          onHover,
          "absolute flex flex-col gap-2 *:pointer-events-auto",
          wall
            ? cn("inset-x-4 items-end", logo ? "top-20" : "top-4")
            : "inset-x-2 bottom-3 items-center",
        )}
      >
        <Uploading file={file} />
        <Bar>
          <BarButton
            aria-label="Change image"
            disabled={file.busy}
            onClick={() => file.input.current?.click()}
          >
            {file.busy ? "Uploading…" : "Change"}
          </BarButton>
          {placed ? <LayoutMenu layout={p.layout} onPick={(layout) => patch({ layout })} /> : null}
          {placed && (p.layout === "split" || p.layout === "float") ? (
            <BarButton onClick={() => patch({ side: right ? "left" : "right" })}>
              Move {right ? "left" : "right"}
            </BarButton>
          ) : null}
          {wall ? (
            <label className={cn("flex items-center gap-2.5 font-medium", item)}>
              Transparency
              <input
                type="range"
                min={least}
                max={100}
                value={Math.max(least, p.fade ?? WALLPAPER_FADE)}
                onChange={(e) => patch({ fade: Number(e.target.value) })}
                // The form's own arrow keys walk the questions.
                onKeyDown={(e) => e.stopPropagation()}
                className="h-full w-28 cursor-pointer accent-foreground"
              />
            </label>
          ) : null}
          <BarButton destructive aria-label="Remove image" onClick={() => change(() => undefined)}>
            Remove
          </BarButton>
        </Bar>
      </div>
      {/* After the bar, so it can always be reached. */}
      <div className={cn(onHover, "*:pointer-events-auto")}>
        <Point x={p.x ?? 50} y={p.y ?? 50} onMove={(x, y) => patch({ x, y })} />
      </div>
    </div>
  );
}

function LayoutMenu({
  layout,
  onPick,
}: {
  layout: PictureLayout;
  onPick: (layout: PictureLayout) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<BarButton aria-label={`Image layout: ${NAMES[layout]}`} />}>
        {NAMES[layout]}
        <ChevronDownIcon aria-hidden className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-52">
        {PICTURE_LAYOUTS.map((l) => (
          <DropdownMenuItem key={l} className="gap-3" onClick={() => onPick(l)}>
            <LayoutIcon layout={l} />
            {NAMES[l]}
            {l === layout ? (
              <>
                <CheckIcon aria-hidden className="ml-auto size-4" />
                <span className="sr-only"> (current)</span>
              </>
            ) : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Where the picture (dark) and the words (two lines) go: [x, y, width, height] of each. */
const SKETCH: Record<PictureLayout, { picture: number[]; words: [number, number] }> = {
  stack: { picture: [10, 3, 16, 8], words: [10, 14] },
  cover: { picture: [1, 1, 34, 9], words: [10, 14] },
  split: { picture: [1, 1, 17, 22], words: [21, 9] },
  float: { picture: [4, 7, 12, 10], words: [21, 9] },
  wallpaper: { picture: [1, 1, 34, 22], words: [12, 9] },
};

function LayoutIcon({ layout }: { layout: PictureLayout }) {
  const { picture, words } = SKETCH[layout];
  const [x, y, width, height] = picture;
  const wall = layout === "wallpaper";
  const line = wall ? "fill-foreground" : "fill-foreground/45";
  return (
    <svg viewBox="0 0 36 24" aria-hidden="true" className="w-9 shrink-0">
      <rect x=".5" y=".5" width="35" height="23" rx="1.5" className="fill-card stroke-border" />
      <rect
        {...{ x, y, width, height }}
        className={wall ? "fill-foreground/25" : "fill-foreground"}
      />
      <rect x={words[0]} y={words[1]} width="11" height="2" className={line} />
      <rect x={words[0]} y={words[1] + 4} width="7" height="2" className={line} />
    </svg>
  );
}

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-5, 0],
  ArrowRight: [5, 0],
  ArrowUp: [0, -5],
  ArrowDown: [0, 5],
};
const percent = (n: number) => Math.round(Math.min(100, Math.max(0, n)));

/** The part of a picture that stays in sight when it is cropped: drag it, or the arrow keys. */
export function Point({
  x,
  y,
  onMove,
}: {
  x: number;
  y: number;
  onMove: (x: number, y: number) => void;
}) {
  const drag = (e: PointerEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
    if (!box || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    onMove(
      percent(((e.clientX - box.left) / box.width) * 100),
      percent(((e.clientY - box.top) / box.height) * 100),
    );
  };
  return (
    <button
      type="button"
      aria-label={`What stays in sight: ${x}% across, ${y}% down. Arrow keys move it.`}
      title="Drag to what should stay in sight"
      style={{ left: `clamp(16px, ${x}%, 100% - 16px)`, top: `clamp(16px, ${y}%, 100% - 16px)` }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={drag}
      onKeyDown={(e) => {
        const by = STEPS[e.key];
        if (!by) return;
        // The form's own arrow keys walk the questions.
        e.preventDefault();
        e.stopPropagation();
        onMove(percent(x + by[0]), percent(y + by[1]));
      }}
      className="absolute size-6 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-2 border-card bg-foreground/60 outline-none after:absolute after:-inset-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:cursor-grabbing"
    />
  );
}

/** The controls for the selected page, for FormRenderer's `editing`. */
export function pageTools(
  draft: FormDefinition,
  edit: Edit,
  selected: Selection,
  plan: PlanKey,
): PageTools {
  const theme = settingsOf(draft).theme;
  const logo = (
    <LogoTools
      logoId={theme.logoId}
      paid={hasFeature(plan, "logo")}
      set={(logoId) => edit((d) => setSettings(d, { theme: { ...settingsOf(d).theme, logoId } }))}
    />
  );
  const find = (d: FormDefinition) =>
    selected?.kind === "ending"
      ? d.endings?.find((e) => e.id === selected.id)
      : selected?.kind === "welcome"
        ? d.welcome
        : d.questions.find((q) => q.id === selected?.id);
  const page = find(draft);
  if (!selected || !page) return { logo, picture: null, add: null };
  const change: Change = (to) =>
    edit((d) => {
      const now = find(d);
      return now ? setPicture(d, selected.id, selected.kind, to(pictureOf(now))) : d;
    });
  const picture = pictureOf(page);
  return {
    logo,
    picture: picture && (
      <PictureTools
        key={selected.id}
        picture={picture}
        change={change}
        logo={theme.logoId !== undefined}
        least={leastFade(theme)}
        placed={selected.kind !== "question" || draft.layout === "steps"}
      />
    ),
    add: picture ? null : (
      <AddPicture key={selected.id} change={change} logo={theme.logoId !== undefined} />
    ),
  };
}
