import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { withDb } from "@/db/client.ts";
import { resolveProjectBySlug } from "@/db/projects.ts";
import { classifyHost } from "@/lib/host.ts";
import { readProjectSnapshot } from "@/lib/snapshot.ts";
import { hostConfig } from "@/lib/spike.ts";
import { recordView, viewDataPoint } from "@/lib/views.ts";
import { TurnstileForm } from "./turnstile-form";

export const dynamic = "force-dynamic";

// Public page on <project>.PAGES_DOMAIN (proxy.ts already rejected other hosts). The
// project, and so the workspace, comes from the Host header via Postgres; the page itself
// from the KV snapshot only (no Postgres fallback in this spike, see docs/PROGRESS.md).
export default async function PublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cfg = hostConfig();
  const site = classifyHost((await headers()).get("host"), cfg);
  if (site.kind !== "pages") notFound();
  const project = await withDb((db) => resolveProjectBySlug(db, site.projectSlug));
  const snap = project ? await readProjectSnapshot(env.SNAPSHOTS, project, cfg.pagesDomain, slug) : null;
  if (!snap) {
    console.log(JSON.stringify({ op: "snapshot.miss", requestId: crypto.randomUUID() }));
    notFound();
  }
  recordView(env.VIEWS, viewDataPoint(snap.workspaceId, "spike_page", snap.slug));

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">{snap.title}</h1>
      <p data-testid="snapshot-version">
        version {snap.version}, published {snap.publishedAt}
      </p>
      <TurnstileForm siteKey={env.TURNSTILE_SITE_KEY} />
    </main>
  );
}
