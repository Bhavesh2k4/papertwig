// A small square of colour per project, from its id, so it stays when the name changes.
const SWATCHES = ["bg-blue-400", "bg-yellow-200", "bg-pink-300", "bg-orange-400"];

export function swatch(id: string): string | undefined {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SWATCHES[h % SWATCHES.length];
}
