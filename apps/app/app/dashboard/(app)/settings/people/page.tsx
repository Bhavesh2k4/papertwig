import { canManageWorkspace, PLANS } from "@papertwig/core";
import { seatsMessage } from "@papertwig/core/invite";
import { inviteSeats, listInvites } from "@papertwig/db/invite";
import { listPeople } from "@papertwig/db/members";
import type { Metadata } from "next";
import Link from "next/link";
import { withWorkspace } from "@/lib/server.ts";
import { UpgradeButton } from "../../../upgrade-button";
import { Group, Row } from "../rows";
import { InviteActions, InviteForm, LeaveWorkspace, RemovePerson } from "./people-forms";

export const metadata: Metadata = { title: "People" };
export const dynamic = "force-dynamic";

const joined = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const expires = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

// Settings › People (Phase 6b slices 3a and 3b): everyone in the workspace. The owner
// invites, resends and cancels, and removes members; a member sees the list and can leave.
export default async function PeoplePage() {
  const now = new Date();
  const { workspace, people, userId, invites, seats } = await withWorkspace(
    async ({ db, workspace, userId }) => {
      const owner = canManageWorkspace(workspace.role);
      return {
        workspace,
        people: await listPeople(workspace.id, db),
        userId,
        invites: owner ? await listInvites(workspace.id, db) : [],
        seats: owner ? await inviteSeats(workspace.id, db, now) : null,
      };
    },
  );
  const owner = canManageWorkspace(workspace.role);
  const limit = seats?.limit ?? 0;
  // Full, on a plan that sells extra seats: a way to add one (Phase 6b slice 4).
  const addSeat =
    seats !== null && seats.used >= limit && PLANS[seats.plan].extraSeatPrice !== null;

  return (
    <div className="grid gap-6">
      {seats ? (
        <Group label="Invite">
          {limit === 0 ? (
            <Row title="Invite people" description={seatsMessage(0, 0)}>
              <UpgradeButton owner />
            </Row>
          ) : (
            <Row
              title="Invite by email"
              description={
                <>
                  {`${seats.used} of ${limit} ${limit === 1 ? "seat" : "seats"} used across your workspaces. Members make and edit projects and forms, publish, and read responses.`}
                  {addSeat ? (
                    <>
                      {" "}
                      <Link
                        href="/dashboard/settings/plan"
                        className="text-tool-ink underline underline-offset-4"
                      >
                        Add a seat
                      </Link>
                    </>
                  ) : null}
                </>
              }
            >
              <InviteForm />
            </Row>
          )}
        </Group>
      ) : null}

      {invites.length > 0 ? (
        <Group label="Invited">
          {invites.map((i) => (
            <Row
              key={i.id}
              title={<span className="break-all">{i.email}</span>}
              description={
                i.expiresAt > now
                  ? `Link works until ${expires.format(i.expiresAt)}`
                  : "Link expired"
              }
            >
              <InviteActions id={i.id} email={i.email} />
            </Row>
          ))}
        </Group>
      ) : null}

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
