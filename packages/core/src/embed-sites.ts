// Which sites may show a form in a frame (Phase 5 slice 1, owner): a form's
// `settings.embedSites`. Empty means any site. The pages Worker turns the list into the
// embed page's `Content-Security-Policy: frame-ancestors`, so browsers refuse the form
// anywhere else. Every entry goes into a response header, so an entry is accepted only
// when it reads as one plain site; nothing else (a `;`, quotes, spaces, paths) gets
// through. No Zod, so the builder and the pages Worker may import it.
//
//   example.com, https://example.com, https://example.com/  ->  https://example.com
//   *.example.com                                           ->  https://*.example.com
//   example.com:8443                                        ->  https://example.com:8443
//   localhost:3000, http://app.localhost:5173 (testing)     ->  http://...
//
// Plain http only for localhost: anything public must be https.

const SITE = /^(?:(https?):\/\/)?(\*\.)?([a-z0-9.-]+)(?::(\d{1,5}))?\/?$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const MAX_CHARS = 253;

export const EMBED_SITE_PROBLEM =
  "Enter a site like example.com or *.example.com, without a path. Plain http:// is only for localhost.";

/** The CSP source an entry stands for, or null when it is not one plain site. */
export function embedSiteSource(entry: string): string | null {
  const text = entry.trim().toLowerCase();
  if (text.length === 0 || text.length > MAX_CHARS) return null;
  const m = SITE.exec(text);
  if (!m?.[3]) return null;
  const [, scheme, wildcard = "", host, port] = m;
  const labels = host.split(".");
  if (!labels.every((l) => LABEL.test(l))) return null;
  const local = host === "localhost" || host.endsWith(".localhost");
  // A public site has a dot and a top-level name with a letter: no IP addresses, and a
  // wildcard needs a whole domain after it (no *.com).
  if (!local) {
    const top = labels.at(-1) ?? "";
    if (labels.length < 2 || !/[a-z]/.test(top)) return null;
    if (scheme === "http") return null;
  }
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65_535)) return null;
  const s = scheme ?? (local ? "http" : "https");
  return `${s}://${wildcard}${host}${port ? `:${port}` : ""}`;
}

/** The first entry that is not a site, for the builder to point at; null when all are. */
export function embedSitesProblem(entries: readonly string[]): string | null {
  return entries.find((e) => embedSiteSource(e) === null) ?? null;
}

/**
 * The `frame-ancestors` value for a form: `*` when no sites are listed, else the listed
 * sites. An entry that is not a site is dropped; if none is left, no site may frame it.
 */
export function frameAncestors(entries: readonly string[] | undefined): string {
  if (!entries || entries.length === 0) return "*";
  const sources = [...new Set(entries.map(embedSiteSource).filter((s) => s !== null))];
  return sources.length > 0 ? sources.join(" ") : "'none'";
}
