import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// The member role's guard (Phase 6b slice 3a; core canManageWorkspace). Every Server Action
// and route handler under the app is named below as the owner's or as open to members, so a
// new one fails here until someone decides. An owner-only one must call canManageWorkspace
// itself: hiding a button is not security (AGENTS.md).

const APP = join(import.meta.dirname, "..");

/** Each must call canManageWorkspace( in its own body. */
const OWNER_ONLY: Record<string, string[]> = {
  "dashboard/(app)/settings/actions.ts": ["renameWorkspaceAction", "deleteWorkspaceAction"],
  "dashboard/(app)/settings/export/route.ts": ["GET"],
  "dashboard/(app)/settings/people/actions.ts": [
    "removePersonAction",
    "inviteAction",
    "resendInviteAction",
    "cancelInviteAction",
  ],
  "dashboard/(app)/settings/webhooks/actions.ts": [
    "createWebhookAction",
    "rotateWebhookAction",
    "setWebhookActiveAction",
    "deleteWebhookAction",
    "replayDeliveryAction",
    "setWebhookFormsAction",
  ],
  "dashboard/(app)/forms/actions.ts": ["deleteFormAction"],
  "dashboard/(app)/projects/actions.ts": ["deleteProjectAction"],
  // Delete only; approving and rejecting are open to members (Phase 8 slice 3).
  "dashboard/(app)/projects/[slug]/testimonials/actions.ts": ["decideTestimonialsAction"],
  // A key that reads the business's payments (Phase 10).
  "dashboard/(app)/projects/[slug]/testimonials/collect/payment-actions.ts": [
    "connectPaymentsAction",
    "disconnectPaymentsAction",
  ],
  "dashboard/(app)/projects/domain-actions.ts": [
    "addDomainAction",
    "removeDomainAction",
    "checkDomainAction",
    "reconnectDomainAction",
  ],
  "dashboard/(builder)/forms/[formId]/actions.ts": ["setWebhookFormAction"],
  "dashboard/(builder)/forms/[formId]/waitlist/actions.ts": ["removeEntryAction"],
  "dashboard/(builder)/forms/[formId]/waitlist/export/route.ts": ["GET"],
  // Delete only; moving to Spam and back is open to members.
  "dashboard/(builder)/forms/[formId]/responses/actions.ts": ["responsesAction"],
  "dashboard/(builder)/forms/[formId]/responses/export/route.ts": ["GET"],
};

/** Checked in lib/billing (owned, check, startCheckout, openPortal), whose tests cover a member. */
const BILLING: Record<string, string[]> = {
  "dashboard/(app)/settings/plan/actions.ts": [
    "startCheckoutAction",
    "openPortalAction",
    "previewSwitchAction",
    "switchPlanAction",
    "keepAction",
    "previewExtrasAction",
    "setExtrasAction",
  ],
};

/** Members may: make and edit projects and forms, publish, read responses, their own things. */
const OPEN: Record<string, string[]> = {
  // Who gets in first, as with a form's other settings.
  "dashboard/(builder)/forms/[formId]/waitlist/actions.ts": ["setOrderAction"],
  "dashboard/workspace-actions.ts": ["createWorkspaceAction", "openWorkspaceAction"],
  "dashboard/(app)/settings/actions.ts": ["updateProfileAction"],
  // A person's own AI app connections (Phase 8b slice 1), found by their user id; the
  // workspaces they tick are checked as theirs, on a plan with MCP (db mcp.ts).
  "dashboard/(app)/account/actions.ts": ["saveConnectionWorkspacesAction", "disconnectAppAction"],
  "connect/actions.ts": ["consentAction"],
  "dashboard/(app)/settings/people/actions.ts": ["leaveWorkspaceAction"],
  "dashboard/(app)/forms/actions.ts": ["createFormAction", "saveDraftAction", "publishFormAction"],
  "dashboard/(app)/projects/actions.ts": [
    "createProjectAction",
    "renameProjectAction",
    "starProjectAction",
  ],
  // Saved themes: a form copies one, so deleting it changes no form.
  "dashboard/(builder)/forms/[formId]/actions.ts": [
    "setPasswordAction",
    "saveQrStyleAction",
    "saveThemeAction",
    "deleteThemeAction",
  ],
  // A response made into a testimonial (Phase 8 slice 5b), as adding one is.
  "dashboard/(builder)/forms/[formId]/responses/testimonial-actions.ts": ["makeTestimonialAction"],
  // Moderating ideas is everyday work (owner, 2026-12-18); deleting ideas will be the owner's.
  "dashboard/(app)/projects/[slug]/feedback/actions.ts": [
    "openBoardAction",
    "saveBoardSettingsAction",
    "saveDigestsAction",
    "addCategoryAction",
    "renameCategoryAction",
    "removeCategoryAction",
    "setIdeaStatusAction",
  ],
  // The blocks around the board (Phase 10): members too, as its switches (owner, 2026-12-26).
  "dashboard/(app)/projects/[slug]/feedback/board-page-actions.ts": ["saveBoardPageAction"],
  // The owner's tools on an idea (slice 3): everyday moderation too (owner, 2026-12-18).
  "dashboard/(app)/projects/[slug]/feedback/idea-actions.ts": [
    "setReplyAction",
    "mergeIdeaAction",
    "addIdeaAction",
  ],
  // Hiding and deleting comments (slice 4b): removing spam is everyday moderation too.
  "dashboard/(app)/projects/[slug]/feedback/comment-actions.ts": [
    "setCommentHiddenAction",
    "deleteCommentAction",
  ],
  // Changelog posts (slice 6): writing up what shipped is everyday work (owner, 2026-12-22).
  "dashboard/(app)/projects/[slug]/feedback/changelog-actions.ts": [
    "savePostAction",
    "unpublishPostAction",
    "deletePostAction",
    "previewPostAction",
    "findIdeasAction",
  ],
  // Testimonials (Phase 8 slice 1): collecting them is everyday work, as the board's switches.
  // Tags (slice 4): everyday work too.
  "dashboard/(app)/projects/[slug]/testimonials/actions.ts": [
    "setCollectionAction",
    "saveCollectPageAction",
    "tagTestimonialAction",
    "addTagAction",
  ],
  // Invites to leave one (Phase 10): collecting too.
  "dashboard/(app)/projects/[slug]/testimonials/invites/invite-actions.ts": [
    "inviteCustomersAction",
    "removeInviteAction",
  ],
  // Walls (slice 7): choosing what to show is everyday work, as approving.
  "dashboard/(app)/projects/[slug]/testimonials/walls/wall-actions.ts": [
    "createWallAction",
    "saveWallAction",
    "moveWallAction",
    "deleteWallAction",
  ],
  "dashboard/avatars/[testimonialId]/route.ts": ["GET"],
  "dashboard/(app)/route.ts": ["GET"],
  "dashboard/(app)/forms/route.ts": ["GET"],
  "dashboard/(app)/testimonials/route.ts": ["GET"],
  "dashboard/(app)/feedback/route.ts": ["GET"],
  "dashboard/files/[uploadId]/route.ts": ["GET"],
  "dashboard/(builder)/forms/[formId]/open/route.ts": ["GET"],
  // A wall's "Open the wall" (exit gate), as a form's.
  "dashboard/(app)/projects/[slug]/testimonials/walls/[wallId]/open/route.ts": ["GET"],
  "api/forms/[formId]/images/route.ts": ["POST"],
  // Adding and importing testimonials (Phase 8 slice 2; owner, 2026-12-22), as collecting.
  "api/projects/[projectId]/testimonials/route.ts": ["POST"],
  // The logo on the page that collects them (Phase 10).
  "api/projects/[projectId]/testimonials/logo/route.ts": ["POST", "DELETE"],
  // A logo or a banner's picture on the feedback board (Phase 10).
  "api/projects/[projectId]/feedback/image/route.ts": ["POST"],
  "api/projects/[projectId]/testimonials/import/route.ts": ["POST"],
  "api/projects/[projectId]/testimonials/post/route.ts": ["POST"],
  // Reading a public post before adding it (Phase 10): nothing of the workspace is touched.
  "api/posts/read/route.ts": ["POST"],
};

/**
 * No workspace from the session: the provider's signed webhook, the health check, and the
 * invite link, where the token finds the workspace and only the invited address may join.
 */
const PUBLIC: Record<string, string[]> = {
  ".well-known/oauth-authorization-server/api/auth/route.ts": ["GET"], // OAuth metadata (Phase 8b)
  "api/billing/dodo/route.ts": ["POST"],
  "api/health/route.ts": ["GET"],
  "invite/[token]/actions.ts": ["acceptInviteAction"],
  "invite/[token]/sign-in/route.ts": ["POST"],
};

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return files(path);
    return /\.tsx?$/.test(e.name) && !e.name.includes(".test.") ? [path] : [];
  });
}

// Exported functions of "use server" files and route handlers, by file.
function handlers(): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  const dirs = ["dashboard", "api", "invite", "connect", ".well-known"];
  for (const path of dirs.flatMap((d) => files(join(APP, d)))) {
    const text = readFileSync(path, "utf8");
    const isAction = text.startsWith('"use server"');
    const isRoute = path.endsWith("route.ts");
    if (!isAction && !isRoute) continue;
    const names = [...text.matchAll(/^export (?:async )?function ([A-Za-z]+)/gm)].flatMap((m) =>
      m[1] ? [m[1]] : [],
    );
    if (names.length > 0) found[relative(APP, path)] = names;
  }
  return found;
}

// The text of one exported function: from its line to the next top-level export.
function body(file: string, name: string): string {
  const text = readFileSync(join(APP, file), "utf8");
  const start = text.search(new RegExp(`^export (?:async )?function ${name}\\b`, "m"));
  if (start < 0) return "";
  const rest = text.slice(start + 1);
  const end = rest.search(/^export /m);
  return end < 0 ? rest : rest.slice(0, end);
}

const named = (lists: Record<string, string[]>[], file: string) =>
  lists.flatMap((l) => l[file] ?? []);

describe("who may call each action and route", () => {
  it("every one is named as the owner's or as open to members", () => {
    const missing: string[] = [];
    for (const [file, names] of Object.entries(handlers())) {
      const known = named([OWNER_ONLY, BILLING, OPEN, PUBLIC], file);
      for (const n of names) if (!known.includes(n)) missing.push(`${file} ${n}`);
    }
    expect(missing).toEqual([]);
  });

  it("an owner-only one checks the role itself", () => {
    const unchecked: string[] = [];
    for (const [file, names] of Object.entries(OWNER_ONLY)) {
      for (const n of names) {
        if (!body(file, n).includes("canManageWorkspace(")) unchecked.push(`${file} ${n}`);
      }
    }
    expect(unchecked).toEqual([]);
  });

  it("names only ones that exist", () => {
    const all = handlers();
    const stale: string[] = [];
    for (const list of [OWNER_ONLY, BILLING, OPEN, PUBLIC]) {
      for (const [file, names] of Object.entries(list)) {
        for (const n of names) if (!all[file]?.includes(n)) stale.push(`${file} ${n}`);
      }
    }
    expect(stale).toEqual([]);
  });
});
