import { workerName } from "./worker-name.ts";

// Cloudflare resources per build mode, used by the cloudflare.config.ts files. Preview and
// production never share a database or a queue.

// Hyperdrive configs `papertwig-preview` and `papertwig-production` (caching off, direct
// Neon host; ARCHITECTURE.md). Not secrets: an ID is useless without the account's token.
const HYPERDRIVE_IDS = {
  preview: "d995f7bdeaac4102a18c00848174f443",
  production: "6a42e68e68d2467f9b7b92588643c1e4",
} as const;

// `vite dev`, `cf workers types` and local builds connect to the Docker database through
// the binding's dev connection string; the ID is then never used.
export function hyperdriveId(mode: string | undefined): string {
  workerName("check", mode);
  return mode === "preview" ? HYPERDRIVE_IDS.preview : HYPERDRIVE_IDS.production;
}

// Local Docker Postgres (docker-compose.yml). Its password is the documented dev value,
// not a secret; the database listens on 127.0.0.1 only.
export const LOCAL_DATABASE_URL = "postgres://postgres:postgres@localhost:5434/papertwig";

// The outbox queue and its dead-letter queue (`-preview` suffix in preview).
export function outboxQueue(mode: string | undefined): { name: string; deadLetter: string } {
  const name = workerName("papertwig-outbox", mode);
  return { name, deadLetter: `${name}-dlq` };
}

// KV namespaces `papertwig-snapshots-preview` and `papertwig-snapshots` (Phase 3 slice 5),
// created by cf on 2026-12-08. They hold copies of published form versions, written by the
// jobs Worker and read by the pages Worker. Not secrets, like the Hyperdrive IDs. Local dev
// and local builds use Miniflare's local KV under the same ID; nothing remote is touched.
const SNAPSHOTS_KV_IDS = {
  preview: "dc292fc8c4ad46dab16e8a4758c32c29",
  production: "9bc77d0917614a3bab39a86a8e4ddc14",
} as const;

export function snapshotsKvId(mode: string | undefined): string {
  workerName("check", mode);
  return mode === "preview" ? SNAPSHOTS_KV_IDS.preview : SNAPSHOTS_KV_IDS.production;
}

// R2 buckets `papertwig-uploads-preview` and `papertwig-uploads` (Phase 3 slice 6) for
// visitors' files, signatures and picture-choice images. Local dev and local builds use
// Miniflare's local R2 under the same name (shared by the apps through one persist folder,
// see vite.config.ts); nothing remote is touched.
export function uploadsBucket(mode: string | undefined): string {
  return workerName("papertwig-uploads", mode);
}

// Workers rate limiting namespaces are numbers we choose per account; nothing is created
// for them. One for visitor uploads on the pages Worker, separate for preview so preview
// traffic never uses production's budget.
export function uploadRateLimitNamespace(mode: string | undefined): string {
  workerName("check", mode);
  return mode === "preview" ? "3602" : "3601";
}

// Responses per visitor address on the pages Worker (Phase 3 slice 7), apart from uploads.
export function submitRateLimitNamespace(mode: string | undefined): string {
  workerName("check", mode);
  return mode === "preview" ? "3604" : "3603";
}

// Form analytics events per visitor address on the pages Worker (Phase 5 slice 7).
export function eventsRateLimitNamespace(mode: string | undefined): string {
  workerName("check", mode);
  return mode === "preview" ? "3606" : "3605";
}

// MCP tool calls per minute on the MCP Worker (Phase 8b slice 2), one namespace per paid
// plan because a namespace has one limit (plans.ts mcpCallsPerMinute).
export function mcpRateLimitNamespace(mode: string | undefined, plan: "starter" | "pro"): string {
  workerName("check", mode);
  if (plan === "starter") return mode === "preview" ? "3608" : "3607";
  return mode === "preview" ? "3610" : "3609";
}

// The Analytics Engine dataset for form analytics (Phase 5 slice 7): the pages Worker
// writes, the jobs Worker reads it through the Analytics SQL binding. A dataset is made on
// its first write; nothing is created by hand. Local dev and local builds write nowhere
// (Miniflare's local dataset only forwards to a remote one, and none is set).
export function formEventsDataset(mode: string | undefined): string {
  workerName("check", mode);
  return mode === "preview" ? "papertwig_form_events_preview" : "papertwig_form_events";
}

// The zone customers' own domains come through (Cloudflare for SaaS, Phase 6 slice 6;
// DECISIONS 2026-12-16): papertwig.link in production. Preview has its own domain,
// papertwigstg.page (owner, 2026-12-16; registered for a year), so it gets the same `*/*`
// route and setup as production while its token can never touch production's hostnames.
// Local builds show production's; a domain added locally never connects.
export function customHostnamesZone(mode: string | undefined): string {
  workerName("check", mode);
  return mode === "preview" ? "papertwigstg.page" : "papertwig.link";
}

/** Where a customer's CNAME points: `customers.` in that zone. */
export function customDomainTarget(mode: string | undefined): string {
  return `customers.${customHostnamesZone(mode)}`;
}
