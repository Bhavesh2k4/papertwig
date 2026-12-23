import { timeAgo } from "@papertwig/core/dashboard";
import { clientHost, isMcpScope, MCP_SCOPE_LABEL } from "@papertwig/core/mcp";
import { listConnections, workspaceChoices } from "@papertwig/db/mcp";
import type { Metadata } from "next";
import { avatarSrc } from "@/lib/avatar.ts";
import { withWorkspace } from "@/lib/server.ts";
import { PageFrame } from "../../page-frame";
import { UserAvatar } from "../../user-avatar";
import { Group, Row } from "../settings/rows";
import { ProfileName } from "../settings/settings-forms";
import { ConnectedApp } from "./connected-apps";

export const metadata: Metadata = { title: "Account" };
export const dynamic = "force-dynamic";

// Your own settings, the same in every workspace: photo, name and sign-in address, and the
// AI apps you connected (Phase 8b slice 1). A connection is yours, not a workspace's: it
// reaches the workspaces you tick for it.
export default async function AccountPage() {
  const { user, apps, choices } = await withWorkspace(async ({ db, user, userId }) => ({
    user,
    apps: await listConnections(db, userId),
    choices: await workspaceChoices(db, userId),
  }));
  const now = new Date();
  return (
    <PageFrame>
      <Group label="Profile">
        <Row title="Photo">
          <UserAvatar src={avatarSrc(user)} size={36} className="size-9" />
        </Row>
        <ProfileName name={user.name} />
        <Row title="Email" description="You have signed in with this address.">
          <span className="min-w-0 text-sm break-all text-muted-foreground">{user.email}</span>
        </Row>
      </Group>
      <Group label="Connected AI apps">
        {apps.length === 0 ? (
          <Row
            title="No AI apps connected"
            description="Add Papertwig as a connector in Claude, ChatGPT or Cursor. It asks you to sign in here and choose the workspaces it may reach."
          />
        ) : (
          apps.map((app) => (
            <ConnectedApp
              key={app.clientId}
              app={{
                clientId: app.clientId,
                host: clientHost(app.clientId) ?? app.clientId,
                name: app.name,
                // "just now", "yesterday", "4 days ago" or a date.
                connected: timeAgo(app.connectedAt, now).replace(/^[A-Z](?=[a-z])/, (c) =>
                  c.toLowerCase(),
                ),
                scopes: app.scopes
                  .filter(isMcpScope)
                  .map((s) => MCP_SCOPE_LABEL[s])
                  .filter((s): s is string => s !== null),
                ticked: app.workspaces.map((w) => w.id),
              }}
              choices={choices.map(({ id, name, allowed }) => ({ id, name, allowed }))}
            />
          ))
        )}
      </Group>
    </PageFrame>
  );
}
