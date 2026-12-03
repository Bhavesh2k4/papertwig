import { Host, Slug } from "./snapshot.ts";

// Which site a request is for, from its Host header only (never X-Forwarded-Host; vinext
// ignores that unless VINEXT_TRUSTED_HOSTS is set). Pure, so db/host-checks.ts can run it.
//   app:     the app host (sign-in, dashboard, APIs)
//   pages:   <project slug>.<PAGES_DOMAIN>, one label deep (customer pages)
//   unknown: anything else, served nothing
export type HostConfig = { appHost: string; pagesDomain: string };
export type HostKind =
  | { kind: "app" }
  | { kind: "pages"; projectSlug: string; host: string }
  | { kind: "unknown" };

// Subdomains customers may not take: they look like ours.
const RESERVED = new Set(["www", "app", "api", "admin", "mail", "docs", "blog", "status"]);

export function classifyHost(raw: string | null | undefined, cfg: HostConfig): HostKind {
  const m = /^([^:]+)(?::\d{1,5})?$/.exec((raw ?? "").toLowerCase());
  const host = m?.[1]?.replace(/\.$/, "");
  if (!host || !Host.safeParse(host).success) return { kind: "unknown" };
  if (host === cfg.appHost) return { kind: "app" };
  const suffix = `.${cfg.pagesDomain}`;
  if (!host.endsWith(suffix)) return { kind: "unknown" };
  const label = host.slice(0, -suffix.length);
  // Slug rejects dots (nested subdomains); "xn--" labels are punycode lookalikes.
  if (!Slug.safeParse(label).success || label.startsWith("xn--") || RESERVED.has(label)) return { kind: "unknown" };
  return { kind: "pages", projectSlug: label, host };
}

export function pagesHost(projectSlug: string, pagesDomain: string): string {
  return `${projectSlug}.${pagesDomain}`;
}

// Pages hosts serve only public pages, so the app's routes (and its cookies) never run
// there; the app host does not serve public pages. Static assets skip the Worker.
export function routeAllowed(site: HostKind, pathname: string): boolean {
  const isPublicPage = /^\/p\/[^/]+/.test(pathname);
  if (site.kind === "app") return pathname !== "/p" && !pathname.startsWith("/p/");
  if (site.kind === "pages") return isPublicPage;
  return false;
}
