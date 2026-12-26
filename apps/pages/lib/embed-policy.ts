import { frameAncestors } from "@papertwig/core/embed-sites";
import { BOARD_PATHS } from "@papertwig/core/feedback";
import { type WallSnapshot, wallAncestors } from "@papertwig/core/testimonial-wall";

// Which sites may frame `/embed/<form>` (Phase 5 slice 1): the live version's allowed
// sites (core embed-sites.ts), read by proxy.ts because only it sets response headers.
// One lookup per embed load, not per hosted page. Anything that goes wrong (no such form,
// a failed read, a stored list of the wrong shape) lets no site frame it. The feedback
// launcher's drawer (`/embed/feedback`, Phase 7 slice 9), the roadmap and the changelog are no
// forms: any site may frame them, as they only show what the public board shows.

const PREFIX = "/embed/";

/** The form slug an embed path names; null for any other path, deeper ones included. */
export function embedSlug(pathname: string): string | null {
  if (!pathname.startsWith(PREFIX)) return null;
  const rest = pathname.slice(PREFIX.length);
  if (rest === "" || rest.includes("/")) return null;
  try {
    return decodeURIComponent(rest);
  } catch {
    return null;
  }
}

const BOARD_SLUGS: ReadonlySet<string> = new Set(BOARD_PATHS);

/** Who may frame `/embed/<slug>`: anyone for the board's, else the form's sites. */
export function ancestorsFor(
  slug: string,
  formAncestors: (slug: string) => Promise<string>,
): Promise<string> {
  return BOARD_SLUGS.has(slug) ? Promise.resolve("*") : formAncestors(slug);
}

type Form = { definition: { settings?: { embedSites?: unknown } } };

export async function embedAncestors(
  load: () => Promise<Form | null>,
  onError: (err: unknown) => void,
): Promise<string> {
  try {
    const form = await load();
    if (!form) return "'none'";
    const sites = form.definition.settings?.embedSites;
    if (sites === undefined) return "*";
    // Published versions passed the full schema; this read path does not re-run it.
    if (!Array.isArray(sites) || !sites.every((s) => typeof s === "string")) return "'none'";
    return frameAncestors(sites);
  } catch (err) {
    onError(err);
    return "'none'";
  }
}

// A testimonial wall's embed (Phase 8 slice 7): `/embed/testimonials/<wall>`, framed by the
// sites its owner lists (any when none), read from the wall's copy (lib/wall.ts). No wall,
// a locked one or a failed read: no site.

const WALL_PREFIX = "/embed/testimonials/";

/** The wall slug a wall embed path names; null for any other path. */
export function wallEmbedSlug(pathname: string): string | null {
  if (!pathname.startsWith(WALL_PREFIX)) return null;
  const rest = pathname.slice(WALL_PREFIX.length);
  return rest === "" || rest.includes("/") ? null : rest;
}

export async function wallEmbedAncestors(
  load: () => Promise<{ snapshot: Pick<WallSnapshot, "sites" | "state"> } | null>,
  onError: (err: unknown) => void,
): Promise<string> {
  try {
    const wall = await load();
    return wall ? wallAncestors(wall.snapshot) : "'none'";
  } catch (err) {
    onError(err);
    return "'none'";
  }
}
