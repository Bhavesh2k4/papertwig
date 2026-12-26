import { pagesHost } from "@papertwig/core/pages-url";
import { collectLook } from "@papertwig/core/testimonial-collect";
import { collectionOfSlug } from "@papertwig/db/public-testimonial";
import { CollectBadge, CollectPaper, CollectWords } from "@papertwig/ui/collect-page";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { challengeUrl } from "@/lib/challenge.ts";
import { isCustomHost, projectOfHost } from "@/lib/host.ts";
import { badgeLink, pagesSite, turnstileSiteKey, withPagesDb } from "@/lib/server.ts";
import { TestimonialForm } from "./testimonial-form";

export const dynamic = "force-dynamic";

// A project's testimonial collection form at `<project>.<pages domain>/testimonial` (Dandelion
// Testimonials, Phase 8 slice 1): not found until the owner switches it on; a locked
// project's says it is not open. Posts to /testimonial/submit (lib/testimonial-submit.ts).
// One query per view (db collectionOfSlug).

const loadCollection = cache(async () => {
  const site = pagesSite();
  const host = (await headers()).get("host");
  const slug = host ? await projectOfHost(site, host) : null;
  if (!host || !slug) return null;
  const found = await withPagesDb((db) => collectionOfSlug(db, slug));
  if (!found) return null;
  // On a custom domain Turnstile runs in a frame from the project's pages host.
  const turnstileFrame = isCustomHost(site, host)
    ? challengeUrl(`${site.protocol}//${pagesHost(site, slug)}`, host.toLowerCase(), null)
    : undefined;
  return { ...found, turnstileFrame };
});

export async function generateMetadata(): Promise<Metadata> {
  const found = await loadCollection();
  if (!found) return { title: "Page not found" };
  return { title: `${found.page.title} · ${found.projectName}` };
}

export default async function TestimonialPage() {
  const found = await loadCollection();
  if (!found) notFound();

  const logo = found.logoId ? `/files/logo/${found.logoId}` : null;
  const badge = found.badge ? <CollectBadge href={badgeLink()} /> : null;
  return (
    <main className="flex min-h-dvh flex-col">
      {found.state === "open" ? (
        <TestimonialForm
          projectName={found.projectName}
          page={found.page}
          logo={logo}
          badge={badge}
          asksEmail={found.asksEmail}
          turnstileSiteKey={turnstileSiteKey()}
          turnstileFrame={found.turnstileFrame}
        />
      ) : (
        <CollectPaper
          look={collectLook(found.page.theme)}
          logo={logo}
          badge={badge}
          className="flex-1"
        >
          <CollectWords title={found.page.title} text="" />
          <p role="status" className="text-lg text-muted-foreground">
            This page isn't taking testimonials right now.
          </p>
        </CollectPaper>
      )}
    </main>
  );
}
