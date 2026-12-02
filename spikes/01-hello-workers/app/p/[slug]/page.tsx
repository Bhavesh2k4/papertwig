import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { readSnapshot } from "@/lib/snapshot.ts";
import { SPIKE_HOST } from "@/lib/spike.ts";
import { recordView, viewDataPoint } from "@/lib/views.ts";
import { TurnstileForm } from "./turnstile-form";

export const dynamic = "force-dynamic";

// Public page: reads the KV snapshot only (no Postgres fallback in this spike, see
// docs/PROGRESS.md). The host is fixed until slice 6 resolves it from the request.
export default async function PublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const snap = await readSnapshot(env.SNAPSHOTS, SPIKE_HOST, slug);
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
