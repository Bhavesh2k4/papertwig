import {
  canCreateWorkspace,
  canManageWorkspace,
  currentPeriod,
  PLANS,
  workspaceLimitMessage,
} from "@papertwig/core";
import { noticeLevel } from "@papertwig/core/usage-notice";
import { type ExtraResponses, extraResponses } from "@papertwig/db/extra-responses";
import { listForms } from "@papertwig/db/form";
import { peopleCount } from "@papertwig/db/members";
import { listProjects, listStarredProjectIds } from "@papertwig/db/project";
import { accountMonth } from "@papertwig/db/usage";
import { monthViews } from "@papertwig/db/usage-views";
import { listWorkspaces, ownedWorkspaceCount } from "@papertwig/db/workspace";
import { SidebarInset, SidebarProvider } from "@papertwig/ui/components/sidebar";
import { SIDEBAR_COOKIE, sidebarOpenFromCookie } from "@papertwig/ui/lib/sidebar-state";
import { cookies } from "next/headers";
import { avatarSrc, workspaceAvatarSrc } from "@/lib/avatar.ts";
import { withWorkspace } from "@/lib/server.ts";
import { AppSidebar, type ShellData } from "../app-sidebar";
import { parseRecent, RECENT_COOKIE } from "../nav";
import { type SearchItems, SearchProvider } from "../search-palette";
import { TopBarProvider } from "../top-bar";
import { ExtraBanner, UsageBanner } from "../usage-banner";

// App shell, for every dashboard page but the form builder. Signed-out visitors go to
// /sign-in; a first visit creates the user's workspace. A layout may not re-render on
// client navigation, so this is a convenience, not the guard: every page that reads data,
// every Server Action and every route handler checks the session itself (AGENTS.md).
export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const store = await cookies();
  const recent = parseRecent(store.get(RECENT_COOKIE)?.value);
  const { shell, search, views, held } = await withWorkspace(
    async ({
      db,
      user,
      workspace,
    }): Promise<{
      shell: ShellData;
      search: SearchItems;
      views: { used: number; limit: number };
      held: ExtraResponses;
    }> => {
      const period = currentPeriod(new Date());
      const [forms, projects, used, starred, viewed, memberships, owned, people, held] =
        await Promise.all([
          listForms(workspace.id, db),
          listProjects(workspace.id, db),
          accountMonth(workspace.id, db, "responses", period),
          listStarredProjectIds(workspace.id, db, user.id),
          monthViews(workspace.id, db, period),
          listWorkspaces(db, user.id),
          ownedWorkspaceCount(db, user.id),
          peopleCount(workspace.id, db),
          extraResponses(db, workspace.id, workspace.plan),
        ]);
      const room = canCreateWorkspace(owned);
      const plan = PLANS[workspace.plan];
      const formCount = new Map<string, number>();
      for (const f of forms) formCount.set(f.projectId, (formCount.get(f.projectId) ?? 0) + 1);
      return {
        shell: {
          // Magic-link accounts start without a name.
          user: { name: user.name || user.email, email: user.email, avatar: avatarSrc(user) },
          workspace: {
            id: workspace.id,
            name: workspace.name,
            plan: workspace.plan,
            planName: plan.name,
            avatar: workspaceAvatarSrc(workspace.id),
            owner: canManageWorkspace(workspace.role),
            people,
          },
          workspaces: memberships.map((w) => ({
            id: w.id,
            name: w.name,
            avatar: workspaceAvatarSrc(w.id),
            owner: w.role === "owner",
            open: w.id === workspace.id,
          })),
          newWorkspaceBlocked: room.ok ? null : workspaceLimitMessage(room.limit),
          responses: { used, limit: plan.limits.responses },
          projects: projects.map((p) => ({
            id: p.id,
            name: p.name,
            slug: p.slug,
            forms: formCount.get(p.id) ?? 0,
          })),
          starred,
          recent,
        },
        search: {
          projects: projects.map((p) => ({ id: p.id, name: p.name, slug: p.slug })),
          forms: forms.map((f) => ({ id: f.id, name: f.name, projectName: f.projectName })),
          recent,
        },
        views: { used: viewed, limit: plan.limits.views },
        held,
      };
    },
  );
  const viewsLevel = noticeLevel(views.used, views.limit);

  const defaultOpen = sidebarOpenFromCookie(store.get(SIDEBAR_COOKIE)?.value);

  return (
    <SearchProvider items={search}>
      <SidebarProvider
        defaultOpen={defaultOpen}
        style={{ "--sidebar-width": "15rem" } as React.CSSProperties}
      >
        <AppSidebar data={shell} />
        <SidebarInset>
          <ExtraBanner {...held} plan={shell.workspace.plan} owner={shell.workspace.owner} />
          {viewsLevel ? (
            <UsageBanner level={viewsLevel} {...views} owner={shell.workspace.owner} />
          ) : null}
          {/* Each page draws its own top bar and column (PageFrame), to hold its actions. */}
          <TopBarProvider projects={shell.projects}>{children}</TopBarProvider>
        </SidebarInset>
      </SidebarProvider>
    </SearchProvider>
  );
}
