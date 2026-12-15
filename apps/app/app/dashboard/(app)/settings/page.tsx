import { canManageWorkspace } from "@papertwig/core";
import { buttonVariants } from "@papertwig/ui/components/button";
import { DownloadIcon } from "lucide-react";
import type { Metadata } from "next";
import { avatarSrc } from "@/lib/avatar.ts";
import { withWorkspace } from "@/lib/server.ts";
import { UserAvatar } from "../../user-avatar";
import { Group, Row } from "./rows";
import { DeleteWorkspace, ProfileName, WorkspaceName } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const EXPORT = "/dashboard/settings/export";

// Settings › General: Profile and Workspace side by side when there is room, the danger
// zone under both. Plan and usage, and Webhooks, are the other tabs (layout.tsx).
export default async function SettingsPage() {
  const { user, workspace } = await withWorkspace(async ({ user, workspace }) => ({
    user,
    workspace,
  }));
  const manage = canManageWorkspace(workspace.role);

  return (
    <div className="@container grid gap-6">
      <div className="grid gap-6 @3xl:grid-cols-2 @3xl:items-start">
        <Group label="Profile">
          <Row title="Photo">
            <UserAvatar src={avatarSrc(user)} size={36} className="size-9" />
          </Row>
          <ProfileName name={user.name} />
          <Row title="Email" description="You sign in with this address.">
            <span className="min-w-0 text-sm break-all text-muted-foreground">{user.email}</span>
          </Row>
        </Group>

        <Group label="Workspace">
          {manage ? (
            <WorkspaceName name={workspace.name} />
          ) : (
            <Row title="Name" description="Only the owner can change the workspace.">
              <span className="min-w-0 text-sm break-words">{workspace.name}</span>
            </Row>
          )}
          {manage ? (
            <Row title="Export" description="Download everything in this workspace.">
              <a
                href={EXPORT}
                download
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <DownloadIcon aria-hidden />
                Export everything
              </a>
            </Row>
          ) : null}
        </Group>
      </div>

      {manage ? (
        <Group label="Danger zone" danger>
          <Row
            title="Delete workspace"
            description={`Deletes ${workspace.name} and everything in it. This can’t be undone.`}
          >
            <DeleteWorkspace name={workspace.name} />
          </Row>
        </Group>
      ) : null}
    </div>
  );
}
