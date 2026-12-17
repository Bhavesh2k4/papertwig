"use server";

import { hashVerifyToken, VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import { acceptInvite } from "@papertwig/db/invite-accept";
import { setOpenWorkspace } from "@papertwig/db/workspace";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withSessionDb } from "@/lib/server.ts";
import { PROJECTS_HREF } from "../../dashboard/nav";

// Joining from an invite link (Phase 6b slice 3b). The workspace comes from the invite the
// token finds, and the address from the session: the link only works for the person it
// was sent to, once. On success the new workspace opens in this login.
export async function acceptInviteAction(token: unknown): Promise<void> {
  if (typeof token !== "string" || !VERIFY_TOKEN_PATTERN.test(token)) redirect("/sign-in");
  const back = `/invite/${token}`;
  const joined = await withSessionDb(async ({ db, session }) => {
    if (!session) return null;
    const { id, email } = session.user;
    const result = await acceptInvite(db, await hashVerifyToken(token), { id, email }, new Date());
    if (!result.ok) return result.error;
    await setOpenWorkspace(db, id, session.session.id, result.workspaceId);
    log.info("workspace.joined", { workspaceId: result.workspaceId });
    return "ok" as const;
  });
  if (joined === null) redirect(back);
  if (joined !== "ok") redirect(`${back}?error=${joined}`);
  revalidatePath("/dashboard", "layout");
  redirect(PROJECTS_HREF);
}
