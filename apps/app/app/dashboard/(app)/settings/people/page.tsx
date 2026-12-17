import { canManageWorkspace } from "@papertwig/core";
import { listPeople } from "@papertwig/db/members";
import type { Metadata } from "next";
import { withWorkspace } from "@/lib/server.ts";
import { Group, Row } from "../rows";
import { LeaveWorkspace, RemovePerson } from "./people-forms";

export const metadata: Metadata = { title: "People" };
export const dynamic = "force-dynamic";

const joined = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

// Settings › People (Phase 6b slice 3a): everyone in the workspace. The owner removes
// members; a member sees the list and can leave. Invites arrive in slice 3b.
export default async function PeoplePage() {
  const { workspace, people, userId } = await withWorkspace(async ({ db, workspace, userId }) => ({
    workspace,
    people: await listPeople(workspace.id, db),
    userId,
  }));
  const owner = canManageWorkspace(workspace.role);

  return (
    <div className="grid gap-6">
      <Group label={people.length === 1 ? "1 person" : `${people.length} people`}>
        {people.map((p) => (
          <Row
            key={p.id}
            title={
              <span className="break-words">
                {p.name || p.email}
                {p.userId === userId ? <span className="text-muted-foreground"> (you)</span> : null}
              </span>
            }
            description={
              <span className="break-all">
                {p.email} · {p.role === "owner" ? "Owner" : "Member"} · joined{" "}
                {joined.format(p.joinedAt)}
              </span>
            }
          >
            {owner && p.role !== "owner" ? (
              <RemovePerson id={p.id} name={p.name || p.email} />
            ) : null}
          </Row>
        ))}
        {owner && people.length === 1 ? (
          <Row
            title="Just you so far"
            description="Inviting people is coming soon. Members can make and edit projects and forms, publish, and read responses."
          />
        ) : null}
      </Group>

      {owner ? null : (
        <Group label="Danger zone" danger>
          <Row title="Leave workspace" description={`You lose access to ${workspace.name}.`}>
            <LeaveWorkspace name={workspace.name} />
          </Row>
        </Group>
      )}
    </div>
  );
}
