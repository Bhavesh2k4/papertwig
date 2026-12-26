"use client";

// What is behind the form (Phase 10): one colour, a gradient, or a picture under that colour.

import {
  type FormTheme,
  leastFade,
  mix,
  THEME_DEFAULTS,
  WALLPAPER_FADE,
} from "@papertwig/core/form-theme";
import { Button } from "@papertwig/ui/components/button";
import { useState } from "react";
import { Choice } from "./design-controls";
import { Colour, type Design } from "./design-parts";
import { pictureUrl } from "./files";
import { Point } from "./page-tools";
import { usePicture } from "./picture-slot";

type Kind = "plain" | "gradient" | "picture";
export const backgroundKind = (theme: FormTheme): Kind =>
  theme.picture ? "picture" : theme.gradient ? "gradient" : "plain";

export function BackgroundPart({ design }: { design: Design }) {
  const { theme, set } = design;
  // Picture is chosen before there is one to show.
  const [waiting, setWaiting] = useState(false);
  const kind = waiting && !theme.picture ? "picture" : backgroundKind(theme);
  const pick = (to: Kind) => {
    setWaiting(to === "picture");
    if (to === "picture") return;
    const { background = THEME_DEFAULTS.background, button = THEME_DEFAULTS.button } = theme;
    set({
      picture: undefined,
      gradient: to === "gradient" ? (theme.gradient ?? mix(background, button, 0.18)) : undefined,
    });
  };
  return (
    <>
      <Choice
        label="Fill"
        value={kind}
        options={[
          { value: "plain", label: "Plain" },
          { value: "gradient", label: "Gradient" },
          { value: "picture", label: "Picture" },
        ]}
        onChange={pick}
      />
      <Colour of="background" label={kind === "gradient" ? "Top" : "Colour"} design={design} />
      {kind === "gradient" ? <Colour of="gradient" label="Bottom" design={design} /> : null}
      {kind === "picture" ? <PictureFields design={design} /> : null}
    </>
  );
}

function PictureFields({ design: { theme, set } }: { design: Design }) {
  const p = theme.picture;
  const file = usePicture((imageId) => set({ picture: { fade: p?.fade, imageId } }));
  const least = leastFade(theme);
  const pick = () => file.input.current?.click();
  return (
    <div className="grid gap-2 pt-1">
      {file.fileInput}
      {p ? (
        <>
          <div className="relative aspect-[16/9] overflow-hidden rounded-sm border border-border">
            <img
              crossOrigin="anonymous"
              src={pictureUrl(file.files, p.imageId)}
              alt=""
              draggable={false}
              className="absolute inset-0 size-full object-cover"
            />
            <div>
              <Point
                x={p.x ?? 50}
                y={p.y ?? 50}
                onMove={(x, y) => set({ picture: { ...p, x, y } })}
              />
            </div>
          </div>
          <label className="flex min-h-9 items-center justify-between gap-3 text-[0.8125rem]">
            Transparency
            <input
              type="range"
              min={least}
              max={100}
              value={Math.max(least, p.fade ?? WALLPAPER_FADE)}
              onChange={(e) => set({ picture: { ...p, fade: Number(e.target.value) } })}
              className="h-6 w-[140px] cursor-pointer accent-foreground"
            />
          </label>
        </>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={file.busy} onClick={pick}>
          {file.busy ? "Uploading…" : p ? "Change picture" : "Upload picture"}
        </Button>
        {p ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => set({ picture: undefined })}
          >
            Remove
          </Button>
        ) : null}
      </div>
      <p
        role="status"
        className={file.message && !file.busy ? "text-xs text-destructive" : "sr-only"}
      >
        {file.busy ? "Uploading picture" : file.message}
      </p>
    </div>
  );
}
