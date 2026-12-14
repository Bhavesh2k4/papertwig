import { canManageWorkspace, currentPeriod, PLANS } from "@papertwig/core";
import { listProjects } from "@papertwig/db/project";
import { getUsage } from "@papertwig/db/usage";
import { buttonVariants } from "@papertwig/ui/components/button";
import { PageHeader } from "@papertwig/ui/components/page-header";
import { Progress } from "@papertwig/ui/components/progress";
import { DownloadIcon, WebhookIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { avatarSrc } from "@/lib/avatar.ts";
import { withWorkspace } from "@/lib/server.ts";
import { UserAvatar } from "../../user-avatar";
import { DeleteWorkspace, ProfileForm, SettingsRow, WorkspaceForm } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const EXPORT = "/dashboard/settings/export";
const WEBHOOKS = "/dashboard/settings/webhooks";
const number = new Intl.NumberFormat("en-GB");

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <div>
      <div className="flex justify-between gap-3 text-[0.8125rem] text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">
          {number.format(used)} / {number.format(limit)}
        </span>
      </div>
      <Progress value={Math.min(100, (used / limit) * 100)} aria-label={label} className="mt-1.5" />
    </div>
  );
}

function SectionHeading({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <h2
      className={`mt-4 -mb-2 text-base font-semibold tracking-[-0.01em] first:mt-0 ${danger ? "text-destructive" : ""}`}
    >
      {children}
    </h2>
  );
}

export default async function SettingsPage() {
  const { user, workspace, projects, responses } = await withWorkspace(
    async ({ db, user, workspace }) => ({
      user,
      workspace,
      projects: (await listProjects(workspace.id, db)).length,
      responses: await getUsage(workspace.id, db, "responses", currentPeriod(new Date())),
    }),
  );
  const manage = canManageWorkspace(workspace.role);
  const plan = PLANS[workspace.plan];

  const planRow = (
    <SettingsRow label="Plan">
      <span className="text-sm font-semibold">{plan.name}</span>
      <div className="mt-3 grid gap-x-7 gap-y-3.5 sm:grid-cols-[repeat(2,minmax(0,180px))]">
        <Meter label="Projects" used={projects} limit={plan.limits.projects} />
        <Meter label="Responses" used={responses} limit={plan.limits.responses} />
      </div>
    </SettingsRow>
  );

  return (
    <div className="grid gap-6">
      <PageHeader description="Your profile and this workspace." />

      <SectionHeading>Profile</SectionHeading>
      <ProfileForm
        name={user.name}
        before={
          <>
            <SettingsRow label="Photo">
              <UserAvatar src={avatarSrc(user)} size={48} className="size-12" />
            </SettingsRow>
            <SettingsRow label="Email">
              <span className="text-sm break-all">{user.email}</span>
            </SettingsRow>
          </>
        }
      />

      <SectionHeading>Workspace</SectionHeading>
      {manage ? (
        <WorkspaceForm name={workspace.name}>
          {planRow}
          <SettingsRow label="Export">
            <a
              href={EXPORT}
              download
              className={buttonVariants({ variant: "outline", className: "max-sm:w-full" })}
            >
              <DownloadIcon aria-hidden />
              Export everything
            </a>
          </SettingsRow>
          <SettingsRow label="Webhooks">
            <Link
              href={WEBHOOKS}
              className={buttonVariants({ variant: "outline", className: "max-sm:w-full" })}
            >
              <WebhookIcon aria-hidden />
              Webhooks
            </Link>
            <p className="mt-2 text-[0.8125rem] text-subtle-foreground">
              {plan.limits.webhooks > 0
                ? "Send each new response to your own server."
                : "Send each new response to your own server. Comes with Starter and Pro."}
            </p>
          </SettingsRow>
        </WorkspaceForm>
      ) : (
        <div className="rounded-xl border border-border bg-card px-6">
          <SettingsRow label="Workspace name">
            <span className="text-sm">{workspace.name}</span>
            <p className="mt-1 text-[0.8125rem] text-subtle-foreground">
              Only the owner can change the workspace.
            </p>
          </SettingsRow>
          {planRow}
        </div>
      )}

      {manage ? (
        <>
          <SectionHeading danger>Danger zone</SectionHeading>
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-xl border border-destructive/20 bg-card px-6 py-[22px]">
            <div className="min-w-0 flex-[1_1_320px]">
              <div className="text-sm font-semibold">Delete workspace</div>
              <p className="mt-1 text-[0.8125rem] leading-normal text-subtle-foreground">
                Deletes {workspace.name} and everything in it. This can't be undone, so export
                first.
              </p>
            </div>
            <div className="shrink-0 max-sm:w-full">
              <DeleteWorkspace name={workspace.name} />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
