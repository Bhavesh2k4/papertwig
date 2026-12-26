import { pagesHost } from "@papertwig/core/pages-url";
import { collectLook } from "@papertwig/core/testimonial-collect";
import { readInviteLink } from "@papertwig/core/testimonial-invite";
import { invitedCustomer } from "@papertwig/db/public-invite";
import { collectionOfSlug } from "@papertwig/db/public-testimonial";
import { CollectBadge, CollectPaper, CollectWords } from "@papertwig/ui/collect-page";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { challengeUrl } from "@/lib/challenge.ts";
import { isCustomHost, projectOfHost } from "@/lib/host.ts";
import { badgeLink, pagesSite, turnstileSiteKey, voterKey, withPagesDb } from "@/lib/server.ts";
import { type Invited, TestimonialForm } from "./testimonial-form";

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
  return { ...found, slug, turnstileFrame };
});

export async function generateMetadata(): Promise<Metadata> {
  const found = await loadCollection();
  if (!found) return { title: "Page not found" };
  return { title: `${found.page.title} · ${found.projectName}` };
}

/** The invited customer whose link this is (core testimonial-invite.ts), or null for anyone else. */
async function invitedBy(
  slug: string,
  query: Record<string, string | string[] | undefined>,
): Promise<Invited | null> {
  if (!query.i || !query.t) return null;
  const id = await readInviteLink(await voterKey(), "reply", query.i, query.t);
  const customer = id ? await withPagesDb((db) => invitedCustomer(db, slug, id)) : null;
  return customer && typeof query.t === "string"
    ? { id: customer.id, email: customer.email, token: query.t }
    : null;
}

export default async function TestimonialPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const found = await loadCollection();
  if (!found) notFound();
  const invite = found.state === "open" ? await invitedBy(found.slug, await searchParams) : null;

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
          invite={invite}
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
