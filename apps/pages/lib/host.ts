import { parseHostname } from "@papertwig/core/custom-domain";
import { type PagesSite, projectFromHost } from "@papertwig/core/pages-url";

// Which project a request's Host serves: `<project>.<pages domain>` (core pages-url.ts), or
// a custom domain the jobs Worker listed once it was proven and live (Phase 6 slice 6;
// platform custom-hostnames.ts). Both addresses keep working.

/** The pages site, with the lookup of custom hosts where there is one (not in unit tests). */
export type HostSite = PagesSite & { customHost?: (hostname: string) => Promise<string | null> };

export async function projectOfHost(site: HostSite, host: string): Promise<string | null> {
  const own = projectFromHost(site, host);
  if (own !== null || !site.customHost) return own;
  // Only a plain hostname (no port, not ours) is looked up.
  const name = parseHostname(host);
  if (!name.ok || name.hostname !== host.toLowerCase()) return null;
  return site.customHost(name.hostname);
}

/** True when the host is a custom domain rather than the pages domain. */
export function isCustomHost(site: PagesSite, host: string): boolean {
  return projectFromHost(site, host) === null;
}
