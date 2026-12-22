import { pagesHost } from "@papertwig/core/pages-url";
import { collectionOfSlug } from "@papertwig/db/public-testimonial";
import { MadeWith } from "@papertwig/ui/form";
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
  return { title: `Leave a testimonial · ${found.projectName}` };
}

export default async function TestimonialPage() {
  const found = await loadCollection();
  if (!found) notFound();

  return (
    <main className="flex min-h-dvh flex-col bg-background text-foreground">
      <div className="mx-auto grid w-full max-w-[560px] flex-1 content-start gap-8 px-4 py-10 sm:px-6 sm:py-14">
        <header className="grid gap-2">
          <p className="text-sm font-medium text-muted-foreground">{found.projectName}</p>
          <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">
            Leave a testimonial
          </h1>
          {found.state === "open" ? (
            <p className="text-muted-foreground">
              Tell others what you think of {found.projectName}. It is shown only after the team
              approves it.
            </p>
          ) : null}
        </header>
        {found.state === "open" ? (
          <TestimonialForm
            projectName={found.projectName}
            turnstileSiteKey={turnstileSiteKey()}
            turnstileFrame={found.turnstileFrame}
          />
        ) : (
          <p role="status" className="text-lg text-muted-foreground">
            This page isn't taking testimonials right now.
          </p>
        )}
      </div>
      {found.badge ? (
        <div className="px-4 pb-4 sm:px-6 sm:pb-5">
          <MadeWith href={badgeLink()} />
        </div>
      ) : null}
    </main>
  );
}
