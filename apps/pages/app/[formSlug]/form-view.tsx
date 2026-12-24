import { isLocked } from "@papertwig/core/entitlements";
import {
  AVAILABILITY_MESSAGES,
  answeredCookie,
  availability,
  prefillFromLink,
  readCookie,
  settingsOf,
  unlockCookie,
  withPlan,
} from "@papertwig/core/form-access";
import { checkUnlock } from "@papertwig/core/form-password";
import { hiddenFromLink } from "@papertwig/core/form-recall";
import { formUrl, pagesHost } from "@papertwig/core/pages-url";
import { PLANS } from "@papertwig/core/plans";
import { readRefCode } from "@papertwig/core/waitlist-referral";
import { extraResponses } from "@papertwig/db/extra-responses";
import { countResponses } from "@papertwig/db/public-submission";
import { workspacePlan } from "@papertwig/db/workspace";
import { MadeWith } from "@papertwig/ui/form";
import { themeStyle } from "@papertwig/ui/form-theme";
import { cn } from "@papertwig/ui/lib/utils";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { challengeUrl } from "@/lib/challenge.ts";
import { isCustomHost, projectOfHost } from "@/lib/host.ts";
import { loadPublishedForm } from "@/lib/published-form.ts";
import { badgeLink, pagesSite, turnstileSiteKey, withPagesDb } from "@/lib/server.ts";
import { PasswordPrompt } from "./password-prompt";
import { PublicForm } from "./public-form";

// A published form, hosted at `<project>.<pages domain>/<form slug>` (Phase 3 slice 5) or
// embedded from `/embed/<form slug>` (Phase 5 slice 1). Metadata and the page share one
// load per request. Builder refresh (DECISIONS 2026-12-12): the workspace's plan trims paid
// features, a password keeps the questions on the server until this browser unlocks the
// form, and a closed, full or already answered form says so instead of showing questions.
// The submit route checks all of it again. Every state shows the badge in its corner, as the
// renderer does (Phase 5 slice 2), unless the form hides it on a plan that may (slice 4b;
// withPlan shows it again after a downgrade).
export const loadForm = cache(async (formSlug: string) => {
  const host = (await headers()).get("host");
  return withPagesDb(async (db) => {
    const form = await loadPublishedForm(db, host, formSlug);
    if (!form) return null;
    const plan = await workspacePlan(db, form.workspaceId);
    const definition = withPlan(form.definition, plan);
    // A project beyond the plan after a downgrade shows that it takes no responses.
    const locked = isLocked(form.olderProjects, PLANS[plan].limits.projects);
    const cap = settingsOf(definition).maxResponses;
    const responses = cap && !locked ? await countResponses(db, form.workspaceId, form.formId) : 0;
    // As many extra responses as the plan takes: every form of the account stops (slice 5).
    const { stopped } = await extraResponses(db, form.workspaceId, plan);
    return { ...form, definition, responses, locked, stopped };
  });
});

/**
 * The form itself. Embedded, it sizes to its content (the frame follows its height) rather
 * than filling the window. Its cookies are the site's own and a framing site's browser may
 * not send them, so an embedded form with a password opens in a new tab instead, and "one
 * response per browser" holds only on the hosted page.
 */
export async function FormView({
  formSlug,
  search,
  embed,
}: {
  formSlug: string;
  search: Record<string, string | string[] | undefined>;
  embed: boolean;
}) {
  const form = await loadForm(formSlug);
  if (!form) notFound();
  const link = new URLSearchParams();
  for (const [k, v] of Object.entries(search)) if (typeof v === "string") link.set(k, v);
  const cookies = (await headers()).get("cookie");
  const badgeHref = badgeLink();
  // The form's colours and font (Phase 5 slice 6) on the whole page, so the password prompt,
  // a closed message and the privacy link match the form.
  const theme = themeStyle(form.definition);
  const logoId = settingsOf(form.definition).theme.logoId;

  // Owner's builder mockups: the form fills the window on a white stage; the name is read
  // out but not shown. A password prompt or a closed message sits in the same column, with
  // the badge in the corner as on the form.
  const frame = (body: React.ReactNode) => (
    <main
      style={theme}
      className={cn("flex flex-col bg-card text-foreground", embed ? null : "min-h-dvh")}
    >
      <div className="grid flex-1 place-items-center px-6 py-12">
        <div className="grid w-full max-w-[560px] gap-6">
          {logoId ? (
            <img
              src={`/files/${logoId}`}
              alt=""
              data-testid="form-logo"
              className="h-10 w-auto max-w-[min(240px,100%)] object-contain object-left sm:h-12"
            />
          ) : null}
          <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">
            {form.name}
          </h1>
          {body}
        </div>
      </div>
      {settingsOf(form.definition).badge ? (
        <div className="px-4 pb-4 sm:px-6 sm:pb-5">
          <MadeWith href={badgeHref} />
        </div>
      ) : null}
    </main>
  );

  if (form.passwordHash !== null && embed) {
    return frame(
      <div className="grid justify-items-start gap-4">
        <p className="text-muted-foreground">This form needs a password.</p>
        <a
          href={`/${encodeURIComponent(formSlug)}`}
          target="_blank"
          rel="noopener"
          className="rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Open this form<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>,
    );
  }

  if (
    form.passwordHash !== null &&
    !(await checkUnlock(
      form.passwordHash,
      form.formId,
      readCookie(cookies, unlockCookie(form.formId)),
    ))
  ) {
    return frame(
      <PasswordPrompt formSlug={formSlug} link={link} failed={link.get("unlock") === "failed"} />,
    );
  }

  const open = availability(form.definition, {
    now: new Date(),
    responses: form.responses,
    answeredBefore: readCookie(cookies, answeredCookie(form.formId)) === "1",
    locked: form.locked,
    stopped: form.stopped,
  });
  if (open !== "open") {
    return frame(
      <p role="status" className="text-lg text-muted-foreground">
        {AVAILABILITY_MESSAGES[open]}
      </p>,
    );
  }

  const site = pagesSite();
  const host = (await headers()).get("host") ?? "";
  const project = await projectOfHost(site, host);
  // On a custom domain the share link stays on it, and Turnstile runs in a frame from the
  // project's pages host (lib/challenge.ts).
  const custom = project !== null && isCustomHost(site, host);
  const shareUrl = !project
    ? undefined
    : custom
      ? `${site.protocol}//${host.toLowerCase()}/${formSlug}`
      : formUrl(site, project, formSlug);
  const turnstileFrame =
    project && custom
      ? challengeUrl(
          `${site.protocol}//${pagesHost(site, project)}`,
          host.toLowerCase(),
          embed ? formSlug : null,
        )
      : undefined;
  return (
    <main
      style={theme}
      className={cn("flex flex-col bg-card text-foreground", embed ? null : "min-h-dvh")}
    >
      <h1 className="sr-only">{form.name}</h1>
      <PublicForm
        formSlug={formSlug}
        versionId={form.versionId}
        definition={form.definition}
        hidden={hiddenFromLink(form.definition, link)}
        initial={prefillFromLink(form.definition, link)}
        refCode={readRefCode(link.get("ref") ?? undefined)}
        shareUrl={shareUrl}
        badgeHref={badgeHref}
        turnstileSiteKey={turnstileSiteKey()}
        turnstileFrame={turnstileFrame}
      />
      <PrivacyLink url={settingsOf(form.definition).privacyUrl} />
    </main>
  );
}

/**
 * The owner's privacy notice (Phase 4 slice 7), at the foot of the form. A new tab, so the
 * visitor's answers stay; no referrer or opener, so the form's address and query stay here.
 */
function PrivacyLink({ url }: { url: string | undefined }) {
  if (!url) return null;
  return (
    <footer className="px-6 pb-6 text-center text-sm text-muted-foreground">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        Privacy notice
      </a>
    </footer>
  );
}
