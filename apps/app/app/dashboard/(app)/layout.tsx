import { currentPeriod, PLANS } from "@papertwig/core";
import { listForms } from "@papertwig/db/form";
import { listProjects, listStarredProjectIds } from "@papertwig/db/project";
import { getUsage } from "@papertwig/db/usage";
import { SidebarInset, SidebarProvider } from "@papertwig/ui/components/sidebar";
import { SIDEBAR_COOKIE, sidebarOpenFromCookie } from "@papertwig/ui/lib/sidebar-state";
import { cookies } from "next/headers";
import { avatarSrc, workspaceAvatarSrc } from "@/lib/avatar.ts";
import { withWorkspace } from "@/lib/server.ts";
import { AppSidebar, type ShellData } from "../app-sidebar";
import { parseRecent, RECENT_COOKIE } from "../nav";
import { type SearchItems, SearchProvider } from "../search-palette";
import { TopBarProvider } from "../top-bar";

// App shell, for every dashboard page but the form builder. Signed-out visitors go to
// /sign-in; a first visit creates the user's workspace. A layout may not re-render on
// client navigation, so this is a convenience, not the guard: every page that reads data,
// every Server Action and every route handler checks the session itself (AGENTS.md).
export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const store = await cookies();
  const recent = parseRecent(store.get(RECENT_COOKIE)?.value);
  const { shell, search } = await withWorkspace(
    async ({ db, user, workspace }): Promise<{ shell: ShellData; search: SearchItems }> => {
      const [forms, projects, used, starred] = await Promise.all([
        listForms(workspace.id, db),
        listProjects(workspace.id, db),
        getUsage(workspace.id, db, "responses", currentPeriod(new Date())),
        listStarredProjectIds(workspace.id, db, user.id),
      ]);
      const plan = PLANS[workspace.plan];
      const formCount = new Map<string, number>();
      for (const f of forms) formCount.set(f.projectId, (formCount.get(f.projectId) ?? 0) + 1);
      return {
        shell: {
          // Magic-link accounts start without a name.
          user: { name: user.name || user.email, email: user.email, avatar: avatarSrc(user) },
          workspace: {
            name: workspace.name,
            plan: workspace.plan,
            planName: plan.name,
            avatar: workspaceAvatarSrc(workspace.id),
          },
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
      };
    },
  );

  const defaultOpen = sidebarOpenFromCookie(store.get(SIDEBAR_COOKIE)?.value);

  return (
    <SearchProvider items={search}>
      <SidebarProvider defaultOpen={defaultOpen}>
        <AppSidebar data={shell} />
        <SidebarInset>
          {/* Each page draws its own top bar and column (PageFrame), to hold its actions. */}
          <TopBarProvider projects={search.projects}>{children}</TopBarProvider>
        </SidebarInset>
      </SidebarProvider>
    </SearchProvider>
  );
}
