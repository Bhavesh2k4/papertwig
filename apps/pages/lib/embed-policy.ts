import { frameAncestors } from "@papertwig/core/embed-sites";
import { LAUNCHER_PATH } from "@papertwig/core/launcher";

// Which sites may frame `/embed/<form>` (Phase 5 slice 1): the live version's allowed
// sites (core embed-sites.ts), read by proxy.ts because only it sets response headers.
// One lookup per embed load, not per hosted page. Anything that goes wrong (no such form,
// a failed read, a stored list of the wrong shape) lets no site frame it. The feedback
// launcher's drawer (`/embed/feedback`, Phase 7 slice 9) is no form: any site may frame it.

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

const LAUNCHER_SLUG = LAUNCHER_PATH.slice(PREFIX.length);

/** Who may frame `/embed/<slug>`: anyone for the launcher's drawer, else the form's sites. */
export function ancestorsFor(
  slug: string,
  formAncestors: (slug: string) => Promise<string>,
): Promise<string> {
  return slug === LAUNCHER_SLUG ? Promise.resolve("*") : formAncestors(slug);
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
