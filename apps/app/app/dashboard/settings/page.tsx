import { canManageWorkspace, PLANS } from "@papertwig/core";
import { buttonVariants } from "@papertwig/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@papertwig/ui/components/card";
import { PageHeader } from "@papertwig/ui/components/page-header";
import type { Metadata } from "next";
import { avatarSrc } from "@/lib/avatar.ts";
import { withWorkspace } from "@/lib/server.ts";
import { UserAvatar } from "../user-avatar";
import { DeleteWorkspace, ProfileForm, WorkspaceForm } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const EXPORT = "/dashboard/settings/export";

export default async function SettingsPage() {
  const { user, workspace } = await withWorkspace(async ({ user, workspace }) => ({
    user,
    workspace,
  }));
  const manage = canManageWorkspace(workspace.role);

  return (
    <>
      <PageHeader title="Settings" description="Your profile and workspace." />

      <Card variant="flat">
        <CardHeader>
          <CardTitle>
            <h2>Profile</h2>
          </CardTitle>
          <CardDescription>How you appear in Papertwig.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar src={avatarSrc(user)} size={48} />
            <div className="grid min-w-0">
              {user.name ? <span className="truncate font-semibold">{user.name}</span> : null}
              <span className="truncate text-sm text-muted-foreground">{user.email}</span>
            </div>
          </div>
          <ProfileForm name={user.name} />
        </CardContent>
      </Card>

      <Card variant="flat">
        <CardHeader>
          <CardTitle>
            <h2>Workspace</h2>
          </CardTitle>
          <CardDescription>On the {PLANS[workspace.plan].name} plan.</CardDescription>
        </CardHeader>
        <CardContent>
          {manage ? (
            <WorkspaceForm name={workspace.name} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Only the owner can change the workspace.
            </p>
          )}
        </CardContent>
      </Card>

      {manage ? (
        <>
          <Card variant="flat">
            <CardHeader>
              <CardTitle>
                <h2>Export</h2>
              </CardTitle>
              <CardDescription>
                Download everything in your workspace as one JSON file.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <a href={EXPORT} download className={buttonVariants()}>
                Export everything
              </a>
            </CardContent>
          </Card>

          <Card variant="flat">
            <CardHeader>
              <CardTitle>
                <h2>Delete workspace</h2>
              </CardTitle>
              <CardDescription>
                Deletes {workspace.name} and everything in it. Export first if you want a copy.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <DeleteWorkspace name={workspace.name} />
            </CardContent>
          </Card>
        </>
      ) : null}
    </>
  );
}
