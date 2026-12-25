// The logo as the whole QR code (owner, 2026-12-25): the picture fills the code and each module
// is a small dot on it, in the picture's own colour made dark or light enough to scan. The three
// corners, the timing and the alignment patterns stay whole, so scanners find the code. The
// sizes are the smallest that Apple's scanner read in every test (DECISIONS). No Zod here, so
// the builder may import it.

type Rgb = [number, number, number];

/** The logo's colours, read by the browser: this many cells a side, four bytes each (RGBA). */
export const QR_CELLS = 96;
export type QrCells = ArrayLike<number>;

const DOT = 0.7;
const ROUND_DOT = 0.8;

const channel = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgb) =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

const rgbOf = (hex: string): Rgb => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];
const hexOf = (c: Rgb) =>
  `#${c.map((v) => Math.min(255, Math.floor(v)).toString(16).padStart(2, "0")).join("")}`;

/** The colour, darkened only as far as `ratio` against the background needs. */
function darkened(colour: Rgb, background: string, ratio: number): Rgb {
  const most = (luminance(rgbOf(background)) + 0.05) / ratio - 0.05;
  let c = colour;
  for (let k = 0.95; luminance(c) > most && k >= 0; k -= 0.05) {
    c = [Math.floor(colour[0] * k), Math.floor(colour[1] * k), Math.floor(colour[2] * k)];
  }
  return c;
}

/** The picture's colour behind one module, over the background where it is see-through. */
function behind(cells: QrCells, size: number, row: number, col: number, background: Rgb): Rgb {
  const sum: Rgb = [0, 0, 0];
  const steps = [1 / 6, 3 / 6, 5 / 6];
  for (const dy of steps) {
    for (const dx of steps) {
      const x = Math.floor(((col + dx) / size) * QR_CELLS);
      const y = Math.floor(((row + dy) / size) * QR_CELLS);
      const i = (y * QR_CELLS + x) * 4;
      const alpha = (cells[i + 3] ?? 0) / 255;
      sum[0] += (cells[i] ?? 0) * alpha + background[0] * (1 - alpha);
      sum[1] += (cells[i + 1] ?? 0) * alpha + background[1] * (1 - alpha);
      sum[2] += (cells[i + 2] ?? 0) * alpha + background[2] * (1 - alpha);
    }
  }
  return [sum[0] / 9, sum[1] / 9, sum[2] / 9];
}

const square = (x: number, y: number, d: number) =>
  `M${(x + 0.5 - d / 2).toFixed(2)} ${(y + 0.5 - d / 2).toFixed(2)}h${d}v${d}h${-d}z`;
const circle = (x: number, y: number, d: number) =>
  `M${(x + 0.5 - d / 2).toFixed(2)} ${y + 0.5}a${d / 2} ${d / 2} 0 1 0 ${d} 0a${d / 2} ${d / 2} 0 1 0 ${-d} 0z`;

/** The dots over the picture, as SVG paths, one for each colour. */
export function pictureDots(
  code: {
    size: number;
    dark: (row: number, col: number) => boolean;
    fixed: (row: number, col: number) => boolean;
    /** The corners and the light line round them, drawn apart. */
    corner: (row: number, col: number) => boolean;
  },
  cells: QrCells,
  look: { round: boolean; dotColor: string; background: string; ratio: number; quiet: number },
): string {
  const background = rgbOf(look.background);
  const pale = luminance(background) * 0.8;
  const paths = new Map<string, string[]>();
  const shape = look.round ? circle : square;
  const size = look.round ? ROUND_DOT : DOT;
  for (let r = 0; r < code.size; r++) {
    for (let c = 0; c < code.size; c++) {
      if (code.corner(r, c)) continue;
      const seen = behind(cells, code.size, r, c, background);
      const isPale = luminance(seen) >= pale;
      let fill = look.background;
      if (code.dark(r, c)) {
        // In steps of 8, so a photo does not make a path for every dot.
        const step = seen.map((v) => Math.floor(v / 8) * 8) as Rgb;
        fill = isPale ? look.dotColor : hexOf(darkened(step, look.background, look.ratio));
      } else if (isPale && !code.fixed(r, c)) {
        continue; // Light already.
      }
      const path = paths.get(fill) ?? [];
      const x = c + look.quiet;
      const y = r + look.quiet;
      path.push(code.fixed(r, c) ? square(x, y, 1) : shape(x, y, size));
      paths.set(fill, path);
    }
  }
  return [...paths].map(([fill, path]) => `<path d="${path.join("")}" fill="${fill}"/>`).join("");
}

/** The logo's main colour, dark enough for this background, or null when it has none. */
export function logoColour(cells: QrCells, background: string, ratio: number): string | null {
  // 24 hues, and one more for black and near-black. Greys and white are no colour.
  const areas = Array.from({ length: 25 }, () => ({ count: 0, sum: [0, 0, 0] as Rgb }));
  for (let i = 0; i + 3 < cells.length; i += 4) {
    const r = cells[i] ?? 0;
    const g = cells[i + 1] ?? 0;
    const b = cells[i + 2] ?? 0;
    const max = Math.max(r, g, b);
    const spread = max - Math.min(r, g, b);
    if ((cells[i + 3] ?? 0) < 128 || (max >= 64 && spread < 48)) continue;
    let turn = (r - g) / spread + 4;
    if (max === r) turn = ((g - b) / spread + 6) % 6;
    else if (max === g) turn = (b - r) / spread + 2;
    const area = areas[max < 64 ? 24 : Math.floor(turn * 4) % 24];
    if (!area) continue;
    area.count += 1;
    area.sum = [area.sum[0] + r, area.sum[1] + g, area.sum[2] + b];
  }
  const top = areas.reduce((best, a) => (a.count > best.count ? a : best));
  // Under 2% of the square is a speck, not the logo's colour.
  if (top.count < QR_CELLS * QR_CELLS * 0.02) return null;
  return hexOf(darkened(top.sum.map((v) => v / top.count) as Rgb, background, ratio));
}
