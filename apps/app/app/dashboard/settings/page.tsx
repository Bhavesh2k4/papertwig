import { canManageWorkspace, EXPORT_TABLES, PLANS } from "@papertwig/core";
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
const TABLE_LABELS = { members: "Members", projects: "Projects", usage: "Usage" } as const;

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
                Download your workspace's data: everything as one JSON file, or one table as CSV for
                a spreadsheet.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <a href={`${EXPORT}?format=json`} download className={buttonVariants()}>
                Everything (JSON)
              </a>
              {EXPORT_TABLES.map((table) => (
                <a
                  key={table}
                  href={`${EXPORT}?format=csv&table=${table}`}
                  download
                  className={buttonVariants({ variant: "outline" })}
                >
                  {TABLE_LABELS[table]} (CSV)
                </a>
              ))}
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
