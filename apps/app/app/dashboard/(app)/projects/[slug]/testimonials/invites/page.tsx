import { canManageWorkspace } from "@papertwig/core";
import { hasFeature } from "@papertwig/core/plans";
import {
  INVITE_SHOWS,
  INVITES_PAGE,
  type InviteShow,
  type InviteState,
  inviteMessage,
} from "@papertwig/core/testimonial-invite";
import { type InviteOverview, inviteOverview } from "@papertwig/db/testimonial-invite";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import { cn } from "@papertwig/ui/lib/utils";
import { plantOfTool } from "@papertwig/ui/marks";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  OwnerProvider,
  UpgradeTag,
} from "../../../../../(builder)/forms/[formId]/builder/upgrade-tag";
import { LocalTime } from "../../../../../local-time";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { Pager } from "../../../../../pager";
import { withProject } from "../../../../../project-context";
import { CollectionSwitch } from "../collection-form";
import { TestimonialsNav } from "../testimonials-nav";
import { InviteCustomers } from "./invite-customers";
import { RemoveInvite } from "./remove-invite";

export const metadata: Metadata = { title: "Invites · Dandelion Testimonials" };
export const dynamic = "force-dynamic";

const SHOW_NAMES: Record<InviteShow, string> = {
  all: "All",
  quiet: "No reply yet",
  replied: "Replied",
};
const STATE_NAMES: Record<InviteState, string> = {
  waiting: "Waiting to send",
  sent: "Sent",
  reminded: "Reminded",
  replied: "Replied",
  unsubscribed: "Unsubscribed",
  failed: "Not delivered",
};
const LOUD: Partial<Record<InviteState, string>> = {
  replied: "font-medium text-foreground",
  failed: "text-destructive",
};

// Customers asked by email to leave a testimonial (Phase 10): who was invited, what became of
// each, and the panel that invites more. Owner and members alike, as collecting is.
export default async function InvitesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const show = INVITE_SHOWS.find((s) => s === query.show) ?? "all";
  const page = /^[1-9]\d{0,4}$/.test(String(query.page)) ? Number(query.page) : 1;
  const { project, workspace, overview } = await withProject(
    slug,
    async ({ db, workspace, project }) => ({
      project,
      workspace,
      overview: await inviteOverview(workspace.id, db, project.id, { show, page }),
    }),
  );
  if (!overview) notFound();
  const allowed = hasFeature(workspace.plan, "testimonialInvites");
  const base = projectHref(project.slug, "/testimonials");
  // Always here, also while there are none: anywhere else it would start over, and lose what it
  // says, when the first invite is added.
  const invite =
    allowed && overview.open ? (
      <InviteCustomers
        projectId={project.id}
        message={overview.message ?? inviteMessage(project.name)}
      />
    ) : null;
  const turnOn = <CollectionSwitch projectId={project.id} open label="Turn on your page" />;
  const none = overview.counts.all === 0;

  return (
    <PageFrame actions={invite}>
      <OwnerProvider value={canManageWorkspace(workspace.role)}>
        <div data-tool="testimonials" className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <TestimonialsNav base={base} current="invites" />
          {none ? (
            <EmptyState
              plant={plantOfTool.testimonials}
              className="rounded-sm py-14"
              title="Ask your customers"
              description={
                allowed && !overview.open
                  ? "Each customer gets an email with a link to your testimonial page. Turn the page on first."
                  : "Each customer gets an email with a link to your testimonial page. You see who has replied."
              }
              action={
                allowed ? overview.open ? null : turnOn : <UpgradeTag feature="invites by email" />
              }
            />
          ) : (
            <>
              {allowed ? (
                overview.open ? null : (
                  <Notice action={turnOn}>
                    Your testimonial page is off, so no invites go out.
                  </Notice>
                )
              ) : (
                <Notice action={<UpgradeTag feature="invites by email" />}>
                  Invites are on the paid plans, so no more go out.
                </Notice>
              )}
              <Invites projectId={project.id} base={`${base}/invites`} show={show} {...overview} />
            </>
          )}
        </div>
      </OwnerProvider>
    </PageFrame>
  );
}

function Notice({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-card px-[18px] py-3 text-sm">
      <p>{children}</p>
      {action}
    </div>
  );
}

function Invites({
  projectId,
  base,
  show,
  counts,
  invites,
  page,
}: { projectId: string; base: string; show: InviteShow } & InviteOverview) {
  const href = (of: InviteShow, to?: number) => {
    const query = new URLSearchParams();
    if (of !== "all") query.set("show", of);
    if (to) query.set("page", String(to));
    return query.size > 0 ? `${base}?${query}` : base;
  };
  return (
    <>
      <section
        aria-label="Invites"
        className="overflow-clip rounded-sm border border-border bg-card"
      >
        <nav
          aria-label="Filter invites"
          className="flex overflow-x-auto border-b border-border bg-background"
        >
          {INVITE_SHOWS.map((s) => (
            <Link
              key={s}
              href={href(s)}
              aria-current={show === s ? "page" : undefined}
              className={cn(
                "inline-flex h-11 shrink-0 items-center gap-1.5 border-r border-border px-3.5 text-[0.8125rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-[18px]",
                show === s && "bg-card font-medium text-foreground shadow-[0_1px_0_var(--card)]",
              )}
            >
              {SHOW_NAMES[s]}
              <span className="font-normal text-subtle-foreground tabular-nums">{counts[s]}</span>
            </Link>
          ))}
        </nav>
        {invites.length === 0 ? (
          <p className="px-[18px] py-14 text-center text-sm text-muted-foreground">
            {show === "replied" ? "No replies yet." : "Everyone sent an invite has replied."}
          </p>
        ) : (
          <ul className="m-0 grid list-none divide-y divide-divider p-0">
            {invites.map((i) => (
              <li
                key={i.id}
                className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto_2rem] items-center gap-x-4 py-1.5 pr-2.5 pl-[18px] text-sm pointer-coarse:grid-cols-[minmax(0,1fr)_auto_2.75rem]"
              >
                <span className="truncate" title={i.email}>
                  {i.email}
                </span>
                <span className="grid text-right text-[0.8125rem] text-muted-foreground sm:grid-flow-col sm:gap-4">
                  <span className={LOUD[i.state]}>{STATE_NAMES[i.state]}</span>
                  <span className="tabular-nums sm:w-14">
                    <LocalTime at={i.at} show="day" />
                  </span>
                </span>
                {i.removable ? (
                  <RemoveInvite projectId={projectId} id={i.id} email={i.email} />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <Pager page={page} size={INVITES_PAGE} matched={counts[show]} href={(to) => href(show, to)} />
    </>
  );
}
