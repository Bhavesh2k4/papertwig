import { timeAgo } from "@papertwig/core/dashboard";
import { DOCS_LINKS } from "@papertwig/core/docs-links";
import { clientHost, isMcpScope, MCP_SCOPE_LABEL, mcpActionText } from "@papertwig/core/mcp";
import { listConnections, recentMcpActions, workspaceChoices } from "@papertwig/db/mcp";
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
// AI apps you connected (Phase 8b slice 1), each with the last changes it made (slice 6). A
// connection is yours, not a workspace's: it reaches the workspaces you tick for it.
export default async function AccountPage() {
  const { user, apps, choices } = await withWorkspace(async ({ db, user, userId }) => {
    const connections = await listConnections(db, userId);
    // One query at a time: a connection runs one, and pg 9 refuses a second meanwhile.
    const apps = [];
    for (const app of connections) {
      apps.push({ ...app, actions: await recentMcpActions(db, userId, app.clientId) });
    }
    return { user, apps, choices: await workspaceChoices(db, userId) };
  });
  const now = new Date();
  // "just now", "yesterday", "4 days ago" or a date, mid-sentence.
  const ago = (d: Date) => timeAgo(d, now).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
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
          >
            <a
              href={DOCS_LINKS.aiApps}
              target="_blank"
              rel="noopener"
              className="shrink-0 text-sm font-medium underline underline-offset-4"
            >
              How to connect
            </a>
          </Row>
        ) : (
          apps.map((app) => (
            <ConnectedApp
              key={app.clientId}
              app={{
                clientId: app.clientId,
                host: clientHost(app.clientId) ?? app.clientId,
                name: app.name,
                connected: ago(app.connectedAt),
                scopes: app.scopes
                  .filter(isMcpScope)
                  .map((s) => MCP_SCOPE_LABEL[s])
                  .filter((s): s is string => s !== null),
                ticked: app.workspaces.map((w) => w.id),
                actions: app.actions.map((a, i) => ({
                  key: `${a.at.getTime()}-${i}`,
                  text: mcpActionText(a.tool, a.detail),
                  workspace: a.workspace,
                  when: ago(a.at),
                })),
              }}
              choices={choices.map(({ id, name, allowed }) => ({ id, name, allowed }))}
            />
          ))
        )}
      </Group>
    </PageFrame>
  );
}
