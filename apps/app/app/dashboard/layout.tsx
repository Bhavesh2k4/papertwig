import { currentPeriod, PLANS } from "@papertwig/core";
import { listForms } from "@papertwig/db/form";
import { listProjects } from "@papertwig/db/project";
import { getUsage } from "@papertwig/db/usage";
import { SidebarInset, SidebarProvider } from "@papertwig/ui/components/sidebar";
import { SIDEBAR_COOKIE, sidebarOpenFromCookie } from "@papertwig/ui/lib/sidebar-state";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { avatarSrc } from "@/lib/avatar.ts";
import { withWorkspace } from "@/lib/server.ts";
import { AppSidebar, type SidebarAccount } from "./app-sidebar";
import { projectsItem, toolItems } from "./nav";
import { TopBar } from "./top-bar";

export const metadata: Metadata = { robots: { index: false } };

const formsHref = toolItems.find((t) => t.tool === "forms")?.href ?? "";

// App shell. Signed-out visitors go to /sign-in; a first visit creates the user's
// workspace. A layout may not re-render on client navigation, so this is a convenience,
// not the guard: every page that reads data, every Server Action and every route handler
// checks the session itself (AGENTS.md).
export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const account = await withWorkspace(async ({ db, user, workspace }): Promise<SidebarAccount> => {
    const [forms, projects, used] = await Promise.all([
      listForms(workspace.id, db),
      listProjects(workspace.id, db),
      getUsage(workspace.id, db, "responses", currentPeriod(new Date())),
    ]);
    const plan = PLANS[workspace.plan];
    return {
      // Magic-link accounts start without a name.
      name: user.name || user.email,
      email: user.email,
      avatar: avatarSrc(user),
      workspaceName: workspace.name,
      planName: plan.name,
      responses: { used, limit: plan.limits.responses },
      counts: { [formsHref]: forms.length, [projectsItem.href]: projects.length },
    };
  });

  const store = await cookies();
  const defaultOpen = sidebarOpenFromCookie(store.get(SIDEBAR_COOKIE)?.value);

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar account={account} />
      <SidebarInset>
        <TopBar />
        <div className="grid w-full max-w-[1080px] content-start gap-6 px-4 pt-6 pb-16 md:px-6 md:pt-8 xl:px-10">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
