// Where published pages live (Phase 3 slice 5). No Zod, so client code may import it.
//
// One setting, PAGES_URL, describes the address of every project's pages, with
// `{project}` where the project's slug goes:
//   local dev     http://{project}.localhost:5174
//   local build   http://{project}.localhost:4302
//   preview       https://{project}--preview.papertwig.link
//   production    https://{project}.papertwig.link
// Hosts stay one label deep, so Cloudflare's free certificate covers them (DECISIONS,
// Phase 0 slice 6). A project slug never contains `--`, so a preview host can never be
// read as a production project, nor the other way round.

import { RESERVED_SLUGS, SLUG_MAX, SLUG_MIN, SLUG_PATTERN } from "./project-rules.ts";

/** A parsed PAGES_URL. `hostSuffix` is the host after the slug, port included. */
export type PagesSite = { protocol: "http:" | "https:"; hostSuffix: string };

const PATTERN = /^(https?):\/\/\{project\}((?:\.|--)[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::\d{1,5})?)$/;

/** Reads a PAGES_URL setting; null when it is not of the form above. */
export function parsePagesUrl(value: string): PagesSite | null {
  const m = PATTERN.exec(value);
  if (!m?.[1] || !m[2]) return null;
  return { protocol: m[1] === "https" ? "https:" : "http:", hostSuffix: m[2] };
}

/**
 * The project slug a request's Host names, or null when the host is not a project's pages
 * host: another domain, a deeper or shallower name, a reserved name or a malformed slug.
 */
export function projectFromHost(site: PagesSite, host: string): string | null {
  const h = host.toLowerCase();
  if (!h.endsWith(site.hostSuffix)) return null;
  const slug = h.slice(0, h.length - site.hostSuffix.length);
  if (slug.length < SLUG_MIN || slug.length > SLUG_MAX) return null;
  if (!SLUG_PATTERN.test(slug) || RESERVED_SLUGS.has(slug)) return null;
  return slug;
}

/** `acme.papertwig.link`: the project's pages host, as shown to people. */
export function pagesHost(site: PagesSite, projectSlug: string): string {
  return `${projectSlug}${site.hostSuffix}`;
}

/** `https://acme.papertwig.link/waitlist`: a published form's address. */
export function formUrl(site: PagesSite, projectSlug: string, formSlug: string): string {
  return `${site.protocol}//${pagesHost(site, projectSlug)}/${formSlug}`;
}
