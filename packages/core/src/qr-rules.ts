// A QR code for a form's or waitlist's link (Phase 5 slice 5; DECISIONS 2026-12-14). The
// `qrcode` library only works out the grid; this file draws it as SVG, so the builder's
// preview and both downloads are the same picture. The code always holds the link the
// server worked out for the form, never text the owner typed.
//
// Every plan may style it (owner, 2026-12-23): shapes, colours, a caption and a logo. Every
// style qr.ts's `QrStyle` accepts still scans: dark on light at 7:1 or more, a four-module
// quiet zone always, and a logo forces error correction H and covers at most 22% of the
// code's width. No Zod here, so the builder (a client component) may import it
// (ARCHITECTURE.md, Performance).

/// <reference path="./qrcode-core.d.ts" />
import { create } from "qrcode/lib/core/qrcode.js";
import { contrastRatio, relativeLuminance } from "./contrast.ts";
import { logoColour, pictureDots, type QrCells } from "./qr-picture.ts";

export { QR_CELLS, type QrCells } from "./qr-picture.ts";

export const QR_DOTS = ["square", "rounded", "dots", "classy", "bars"] as const;
export const QR_CORNERS = ["square", "rounded", "circle", "leaf"] as const;
export type QrDots = (typeof QR_DOTS)[number];
export type QrCorners = (typeof QR_CORNERS)[number];

export const QR_CAPTION_MAX = 24;
/** The logo's box, as a share of the code's width (quiet zone not counted). */
export const QR_LOGO_SHARE = 0.22;
const QUIET = 4;
/**
 * WCAG's AAA ratio, not AA's 4.5:1: at 4.5:1 some codes did not scan in our decoder test
 * (jsqr, e2e qr.spec.ts) at some sizes; every pair at 7:1 or more did.
 */
const MIN_CONTRAST = 7;

export const QR_ERRORS = {
  contrast: "Pick colours with more contrast, or phones may not read the code.",
  inverted: "Use dark dots on a light background. Many phones cannot read light on dark.",
  logo: "That logo is not one of this form's pictures. Upload it again.",
} as const;

/** A QR code's design. qr.ts's `QrStyle` checks one. */
export type QrStyle = {
  dots: QrDots;
  corners: QrCorners;
  /** #rrggbb, lowercase. */
  dotColor: string;
  cornerColor: string;
  background: string;
  /** Shown in a band under the code; empty means none. */
  caption: string;
  /** One of the form's own pictures (upload purpose `picture`), or null. */
  logoId: string | null;
  /** The logo is the whole code, not a small box in its middle. */
  logoFill: boolean;
};

/** Why a colour fails on this background, or null when it scans. */
export function colourProblem(colour: string, background: string): string | null {
  if (relativeLuminance(colour) >= relativeLuminance(background)) return QR_ERRORS.inverted;
  if (contrastRatio(colour, background) < MIN_CONTRAST) return QR_ERRORS.contrast;
  return null;
}

/** The plain code, until a design is saved. */
export const PLAIN_QR: QrStyle = {
  dots: "square",
  corners: "square",
  dotColor: "#000000",
  cornerColor: "#000000",
  background: "#ffffff",
  caption: "",
  logoId: null,
  logoFill: false,
};

/** Starting points, from the theme's palette (packages/ui theme.css). */
export const QR_PRESETS: readonly { name: string; style: QrStyle }[] = [
  { name: "Classic", style: PLAIN_QR },
  {
    name: "Ink",
    style: {
      ...PLAIN_QR,
      dots: "rounded",
      corners: "rounded",
      dotColor: "#111679",
      cornerColor: "#2c3cde",
    },
  },
  {
    name: "Dots",
    style: {
      ...PLAIN_QR,
      dots: "dots",
      corners: "circle",
      dotColor: "#4d073c",
      cornerColor: "#711457",
      background: "#fff3f8",
    },
  },
  {
    name: "Framed",
    style: {
      ...PLAIN_QR,
      dots: "classy",
      corners: "rounded",
      dotColor: "#412300",
      cornerColor: "#5d3903",
      background: "#fff7dc",
      caption: "Scan me",
    },
  },
  {
    name: "Leaf",
    style: {
      ...PLAIN_QR,
      dots: "rounded",
      corners: "leaf",
      dotColor: "#0b4a32",
      cornerColor: "#0b4a32",
      background: "#f1f8ee",
    },
  },
  {
    name: "Bars",
    style: {
      ...PLAIN_QR,
      dots: "bars",
      corners: "rounded",
      dotColor: "#7a1220",
      cornerColor: "#7a1220",
    },
  },
];

/** The logo's main colour, for the dots and corners; null when it has none. */
export const colourOfLogo = (cells: QrCells, background: string) =>
  logoColour(cells, background, MIN_CONTRAST);

/** Only an image the browser read itself; never SVG, which can carry scripts. */
const LOGO_DATA = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isLogoData(href: string): boolean {
  return LOGO_DATA.test(href);
}

const escapeXml = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c] ?? c,
  );

type Grid = {
  size: number;
  dark: (row: number, col: number) => boolean;
  /** Timing, alignment and format modules: scanners find the code by them. */
  fixed: (row: number, col: number) => boolean;
};

function grid(url: string, withLogo: boolean): Grid {
  const { modules } = create(url, { errorCorrectionLevel: withLogo ? "H" : "M" });
  const { size } = modules;
  return {
    size,
    dark: (r, c) => r >= 0 && c >= 0 && r < size && c < size && modules.get(r, c) === 1,
    fixed: (r, c) => Boolean(modules.isReserved(r, c)),
  };
}

const inFinder = (size: number, r: number, c: number) =>
  (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

/** One module as a path: a square whose free corners (no neighbour on either side) round. */
function modulePath(x: number, y: number, round: [boolean, boolean, boolean, boolean]) {
  const r = 0.5;
  const [tl, tr, br, bl] = round.map((b) => (b ? r : 0)) as [number, number, number, number];
  const arc = (rad: number, dx: number, dy: number) =>
    rad ? `a${rad} ${rad} 0 0 1 ${dx * rad} ${dy * rad}` : "";
  return (
    `M${x + tl} ${y}h${1 - tl - tr}${arc(tr, 1, 1)}v${1 - tr - br}${arc(br, -1, 1)}` +
    `h${-(1 - br - bl)}${arc(bl, -1, -1)}v${-(1 - bl - tl)}${arc(tl, 1, -1)}z`
  );
}

/** One module of an upright bar: a little narrower, round where the bar ends. */
function barPath(x: number, y: number, top: boolean, bottom: boolean) {
  const arc = (dx: number, dy: number) => `a0.4 0.4 0 0 1 ${dx * 0.4} ${dy * 0.4}`;
  return (
    `M${x + 0.1} ${top ? y + 0.4 : y}${top ? `${arc(1, -1)}${arc(1, 1)}` : "h0.8"}` +
    `V${bottom ? y + 0.6 : y + 1}${bottom ? `${arc(-1, 1)}${arc(-1, -1)}` : "h-0.8"}z`
  );
}

function dotsPath(g: Grid, dots: QrDots, skip: (r: number, c: number) => boolean): string {
  const parts: string[] = [];
  for (let r = 0; r < g.size; r++) {
    for (let c = 0; c < g.size; c++) {
      if (!g.dark(r, c) || inFinder(g.size, r, c) || skip(r, c)) continue;
      const x = c + QUIET;
      const y = r + QUIET;
      // Fixed modules stay square in every style: drawn as dots or leaves, the alignment
      // and timing patterns stop some scanners finding the code (checked with jsqr).
      if (dots === "square" || g.fixed(r, c)) {
        parts.push(`M${x} ${y}h1v1h-1z`);
      } else if (dots === "dots") {
        parts.push(`M${x} ${y + 0.5}a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0z`);
      } else {
        const up = g.dark(r - 1, c);
        const down = g.dark(r + 1, c);
        const left = g.dark(r, c - 1);
        const right = g.dark(r, c + 1);
        const free: [boolean, boolean, boolean, boolean] = [
          !up && !left,
          !up && !right,
          !down && !right,
          !down && !left,
        ];
        // Classy: only the top-left and bottom-right corners round, like a leaf.
        if (dots === "classy") {
          free[1] = false;
          free[3] = false;
        }
        if (dots === "bars") {
          parts.push(barPath(x, y, !up, !down));
          continue;
        }
        parts.push(modulePath(x, y, free));
      }
    }
  }
  return parts.join("");
}

/** A square with its top-left and bottom-right corners round. */
const leaf = (x: number, y: number, w: number, r: number) =>
  `M${x + r} ${y}h${w - r}v${w - r}a${r} ${r} 0 0 1 ${-r} ${r}h${r - w}v${r - w}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/** Under the corners when a picture fills the code: light, with a paler edge around them. */
function cornerPlates(size: number, shape: QrCorners, colour: string): string {
  const round = shape === "circle" ? 3.5 : shape === "rounded" ? 2 : 0;
  return [
    [0, 0],
    [size - 7, 0],
    [0, size - 7],
  ]
    .map(([col = 0, row = 0]) => {
      const x = col + QUIET;
      const y = row + QUIET;
      return (
        `<rect x="${x - 1}" y="${y - 1}" width="9" height="9" rx="${round ? round + 1 : 0}" fill="${colour}" opacity="0.75"/>` +
        `<rect x="${x}" y="${y}" width="7" height="7" rx="${round}" fill="${colour}"/>`
      );
    })
    .join("");
}

/** The three finder patterns ("eyes"): a ring of 7 modules and a centre of 3. */
function corners(size: number, shape: QrCorners, colour: string): string {
  const origins = [
    [0, 0],
    [size - 7, 0],
    [0, size - 7],
  ] as const;
  return origins
    .map(([col, row]) => {
      const x = col + QUIET;
      const y = row + QUIET;
      if (shape === "circle") {
        return (
          `<circle cx="${x + 3.5}" cy="${y + 3.5}" r="3" fill="none" stroke="${colour}" stroke-width="1"/>` +
          `<circle cx="${x + 3.5}" cy="${y + 3.5}" r="1.5" fill="${colour}"/>`
        );
      }
      if (shape === "leaf") {
        return (
          `<path d="${leaf(x + 0.5, y + 0.5, 6, 2.5)}" fill="none" stroke="${colour}" stroke-width="1"/>` +
          `<path d="${leaf(x + 2, y + 2, 3, 1.25)}" fill="${colour}"/>`
        );
      }
      const outer = shape === "rounded" ? 1.5 : 0;
      const inner = shape === "rounded" ? 0.75 : 0;
      return (
        `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="${outer}" fill="none" stroke="${colour}" stroke-width="1"/>` +
        `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${inner}" fill="${colour}"/>`
      );
    })
    .join("");
}

export type QrSvg = { svg: string; width: number; height: number };

/**
 * Draws the code as a standalone SVG document. `logo` is a data URL the browser read from
 * the form's own picture (`isLogoData`); anything else draws no logo. Sizes are in modules;
 * With `style.logoFill`, `cells` are the logo's colours (QR_CELLS a side) and it fills the code.
 * `pixels` sets the width of the picture (the height grows with a caption).
 */
export function renderQrSvg(
  url: string,
  style: QrStyle,
  opts: { logo?: string | null; cells?: QrCells | null; pixels?: number } = {},
): QrSvg {
  const logo = opts.logo && isLogoData(opts.logo) ? opts.logo : null;
  const g = grid(url, logo !== null);
  const side = g.size + QUIET * 2;
  const caption = style.caption.trim();
  const band = caption ? Math.round(side * 0.2) : 0;
  const width = side;
  const height = side + band;
  const pixels = opts.pixels ?? 1024;

  // The logo's box in modules, centred, odd so it lines up with the grid.
  let box = Math.floor(g.size * QR_LOGO_SHARE);
  if (box % 2 === 0) box -= 1;
  const start = (g.size - box) / 2;
  const underLogo = (r: number, c: number) =>
    logo !== null && r >= start && r < start + box && c >= start && c < start + box;

  const fill = logo !== null && style.logoFill && opts.cells ? opts.cells : null;
  const body: string[] = [
    `<rect width="${width}" height="${height}" rx="${caption ? 2 : 0}" fill="${style.background}"/>`,
  ];
  if (logo && fill) {
    const { size } = g;
    const corner = (r: number, c: number) =>
      (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
    body.push(
      `<image href="${escapeXml(logo)}" x="${QUIET}" y="${QUIET}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>`,
      pictureDots({ ...g, corner }, fill, {
        round: style.dots === "dots",
        dotColor: style.dotColor,
        background: style.background,
        ratio: MIN_CONTRAST,
        quiet: QUIET,
      }),
      cornerPlates(size, style.corners, style.background),
    );
  } else {
    body.push(
      `<path d="${dotsPath(g, style.dots, underLogo)}" fill="${style.dotColor}"${
        style.dots === "square" ? ' shape-rendering="crispEdges"' : ""
      }/>`,
    );
  }
  body.push(corners(g.size, style.corners, style.cornerColor));
  if (logo && !fill) {
    const pad = 0.5;
    body.push(
      `<image href="${escapeXml(logo)}" x="${start + QUIET + pad}" y="${start + QUIET + pad}" width="${box - pad * 2}" height="${box - pad * 2}" preserveAspectRatio="xMidYMid meet"/>`,
    );
  }
  if (caption) {
    // A band under the code in the dot colour, the caption in the background colour: the
    // same pair the code itself passed, so the text keeps its contrast too.
    const fontSize = Math.min(band * 0.5, (side * 0.86) / (caption.length * 0.6));
    body.push(
      `<path d="M0 ${side}h${width}v${band - 2}a2 2 0 0 1 -2 2h${-(width - 4)}a2 2 0 0 1 -2 -2z" fill="${style.dotColor}"/>`,
      `<text x="${width / 2}" y="${side + band / 2}" fill="${style.background}" font-family="Inter, Arial, Helvetica, sans-serif" font-weight="700" font-size="${fontSize.toFixed(2)}" text-anchor="middle" dominant-baseline="central">${escapeXml(caption)}</text>`,
    );
  }
  const h = Math.round((pixels * height) / width);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${pixels}" height="${h}">` +
    `<title>${escapeXml(`QR code for ${url}`)}</title>${body.join("")}</svg>`;
  return { svg, width: pixels, height: h };
}
