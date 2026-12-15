import { canManageWorkspace } from "@papertwig/core";
import { buttonVariants } from "@papertwig/ui/components/button";
import { DownloadIcon } from "lucide-react";
import type { Metadata } from "next";
import { withWorkspace } from "@/lib/server.ts";
import { Group, Row } from "./rows";
import { DeleteWorkspace, WorkspaceName } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const EXPORT = "/dashboard/settings/export";

// Settings › General: the workspace, then the danger zone. Plan and usage, and Webhooks,
// are the other tabs (layout.tsx). Your own name and photo are in Account settings.
export default async function SettingsPage() {
  const workspace = await withWorkspace(async ({ workspace }) => workspace);
  const manage = canManageWorkspace(workspace.role);

  return (
    <div className="grid gap-6">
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
