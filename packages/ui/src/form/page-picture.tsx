"use client";

// The picture on a page of the form (Phase 10): above the words, a band across the top, half
// the page, beside the words, or behind them. A narrow stage puts it on top whatever the
// layout, wallpaper aside. The page's words are their own size container, so beside a picture
// they take the phone look when half the stage is that narrow.

import type { PagePicture } from "@papertwig/core/form-picture";
import { type FormTheme, wallpaperLook } from "@papertwig/core/form-theme";
import { cn } from "@papertwig/ui/lib/utils";
import type { CSSProperties, ReactNode } from "react";
import { CORS, FormLogo } from "./stage";
import { colourStyle } from "./theme-style";

/** The builder's controls, drawn on the page they change. */
export type PageTools = {
  /** Beside the logo, or where it would go. */
  logo: ReactNode;
  /** Over the picture: fills it, and lets clicks through between its controls. */
  picture: ReactNode;
  /** The page's top right corner: adds a picture. */
  add: ReactNode;
};

function Picture({
  picture,
  src,
  className,
}: {
  picture: PagePicture;
  src: string;
  className?: string;
}) {
  return (
    <img
      src={src}
      alt=""
      crossOrigin={CORS}
      data-testid="page-picture"
      draggable={false}
      style={{ objectPosition: `${picture.x ?? 50}% ${picture.y ?? 50}%` }}
      className={cn("absolute inset-0 size-full object-cover", className)}
    />
  );
}

/**
 * The form's own picture, behind every page: it stays put while a long page scrolls over it.
 * Its parent is `isolate` and sets wallpaperLook's colours.
 */
export function Backdrop({ src, theme }: { src: string; theme: FormTheme }) {
  const { x = 50, y = 50, fade } = theme.picture ?? {};
  return (
    <div aria-hidden className="absolute inset-0 -z-10">
      <img
        src={src}
        alt=""
        crossOrigin={CORS}
        data-testid="form-picture"
        draggable={false}
        style={{ objectPosition: `${x}% ${y}%` }}
        className="sticky top-0 block h-dvh max-h-full w-full object-cover"
      />
      <div
        className="absolute inset-0 bg-card"
        style={{ opacity: wallpaperLook(theme, fade).veil }}
      />
    </div>
  );
}

/** Pages with several questions: a question's picture sits above it, whatever its layout. */
export function QuestionPicture({
  picture,
  src,
  tools,
}: {
  picture: PagePicture;
  src: string;
  tools?: ReactNode;
}) {
  return (
    <div className="relative mb-5 aspect-[2/1] w-full overflow-hidden rounded-lg">
      <Picture picture={picture} src={src} />
      {tools}
    </div>
  );
}

export function PageFrame({
  picture,
  src,
  logo,
  theme,
  imageUrl,
  tools,
  children,
}: {
  picture: PagePicture | undefined;
  src: string | null;
  logo: string | null;
  theme: FormTheme;
  imageUrl?: (imageId: string) => string;
  tools?: PageTools;
  children: ReactNode;
}) {
  const shown = src && picture ? { picture, src } : null;
  const layout = shown?.picture.layout;
  const box = (className: string) =>
    shown ? (
      <div className={cn("relative shrink-0 overflow-hidden", className)}>
        <Picture {...shown} />
        {tools?.picture}
      </div>
    ) : null;
  const words = (style?: CSSProperties) => (
    <div style={style} className="@container relative flex min-w-0 flex-1 flex-col">
      <FormLogo src={logo} theme={theme} tools={tools?.logo} />
      {layout === "stack" ? (
        <div className="shrink-0 px-6 pt-10 @xl:px-16">
          {box("mx-auto aspect-[2/1] w-full max-w-[480px]")}
        </div>
      ) : null}
      {children}
    </div>
  );

  if (shown && layout === "wallpaper") {
    const look = wallpaperLook(theme, shown.picture.fade);
    return (
      <div className="relative flex flex-1 flex-col">
        <Picture {...shown} />
        {/* The page's own colour over it, so every word stays readable (core form-theme.ts). */}
        <div aria-hidden className="absolute inset-0 bg-card" style={{ opacity: look.veil }} />
        {words(colourStyle(look.colours))}
        {tools?.picture}
      </div>
    );
  }
  const behind = theme.picture && imageUrl ? imageUrl(theme.picture.imageId) : null;
  return (
    <div
      style={behind ? colourStyle(wallpaperLook(theme, theme.picture?.fade).colours) : undefined}
      className={cn(
        "relative isolate flex flex-1 flex-col",
        (layout === "split" || layout === "float") &&
          (shown?.picture.side === "right"
            ? "@min-[640px]:flex-row-reverse"
            : "@min-[640px]:flex-row"),
      )}
    >
      {behind ? <Backdrop src={behind} theme={theme} /> : null}
      {layout === "cover" ? box("h-44 @min-[640px]:h-56") : null}
      {layout === "split" ? box("h-52 @min-[640px]:h-auto @min-[640px]:w-1/2") : null}
      {layout === "float" ? (
        <div className="grid shrink-0 items-center px-6 pt-10 @min-[640px]:w-1/2 @min-[640px]:p-10">
          {box("aspect-[16/10] w-full")}
        </div>
      ) : null}
      {words()}
      {shown ? null : tools?.add}
    </div>
  );
}
