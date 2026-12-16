import type { FormDefinition } from "@papertwig/core";
import { type PagesSite, projectFromHost } from "@papertwig/core/pages-url";
import { FORM_SLUG_MAX, SLUG_PATTERN } from "@papertwig/core/project-rules";
import type { LiveForm } from "@papertwig/db/public-form";

// Finds the published form a request is for (Phase 3 slice 5). Its own file, with the
// database and KV passed in, so it is tested without Workers.
//
// 1. The host names the project (PAGES_URL); the path is the form's slug.
// 2. One Postgres query says which version is live. Deleting or republishing a form
//    shows at once; nothing here trusts a cache about that.
// 3. The version's definition comes from KV, or from Postgres when KV has no copy yet.

export type LoadDeps = {
  findLive: (projectSlug: string, formSlug: string) => Promise<LiveForm | null>;
  readFromKv: (versionId: string) => Promise<unknown>;
  readFromDb: (live: LiveForm) => Promise<unknown>;
};

export type Loaded = {
  workspaceId: string;
  formId: string;
  name: string;
  definition: FormDefinition;
  versionId: string;
  /** Set when visitors must type a password first; checked on the server, never sent. */
  passwordHash: string | null;
  /** Projects of the workspace made before this form's (core isLocked). */
  olderProjects: number;
  source: "kv" | "db";
};

export async function loadLiveForm(
  site: PagesSite,
  host: string | null,
  formSlug: string,
  deps: LoadDeps,
): Promise<Loaded | null> {
  const projectSlug = host ? projectFromHost(site, host) : null;
  if (!projectSlug || !isFormSlug(formSlug)) return null;
  const live = await deps.findLive(projectSlug, formSlug);
  if (!live) return null;
  const cached = await deps.readFromKv(live.versionId);
  const source = isDefinition(cached) ? "kv" : "db";
  const definition = source === "kv" ? cached : await deps.readFromDb(live);
  if (!isDefinition(definition)) {
    // Every version was checked in full when it was published (core publishProblems).
    throw new Error("Published version has no definition");
  }
  return {
    workspaceId: live.workspaceId,
    formId: live.formId,
    name: live.name,
    definition,
    versionId: live.versionId,
    passwordHash: live.passwordHash,
    olderProjects: live.olderProjects,
    source,
  };
}

function isFormSlug(slug: string): boolean {
  return slug.length <= FORM_SLUG_MAX && SLUG_PATTERN.test(slug);
}

// A light shape check, not the full FormDefinition schema: KV and form_version are only
// written from versions that passed it at publish, and parsing Zod's logic checks on every
// view would cost CPU the Free plan does not have (DECISIONS.md, slice 5).
function isDefinition(value: unknown): value is FormDefinition {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { layout?: unknown; questions?: unknown };
  return typeof v.layout === "string" && Array.isArray(v.questions);
}
