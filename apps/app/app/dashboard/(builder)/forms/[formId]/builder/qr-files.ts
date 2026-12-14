"use client";

// The browser half of the Share tab's QR code (Phase 5 slice 5): reading the logo from the
// form's pages host and saving the code as SVG or PNG. Drawing is core's renderQrSvg.

/** The longest side of the logo kept in the SVG: enough for a 2048px PNG, small to embed. */
const LOGO_PIXELS = 512;

/**
 * Reads one of the form's pictures (served from its pages host, which lets the app read
 * pictures: pages lib/files.ts) and re-draws it as a PNG data URL, so the SVG carries the
 * logo itself and a PNG can be drawn from it. Any picture type the browser shows works;
 * the result is always PNG. Null when it cannot be read.
 */
export async function readLogo(src: string): Promise<string | null> {
  try {
    const res = await fetch(src, { mode: "cors", credentials: "omit" });
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const scale = Math.min(1, LOGO_PIXELS / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

export const svgDataUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

function save(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function downloadSvg(svg: string, name: string) {
  save(new Blob([svg], { type: "image/svg+xml" }), `${name}.svg`);
}

/** Draws the SVG at its own size onto a canvas and saves that as PNG. False on failure. */
export async function downloadPng(
  svg: { svg: string; width: number; height: number },
  name: string,
): Promise<boolean> {
  try {
    const img = new Image();
    img.src = svgDataUrl(svg.svg);
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = svg.width;
    canvas.height = svg.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0, svg.width, svg.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return false;
    save(blob, `${name}.png`);
    return true;
  } catch {
    return false;
  }
}
