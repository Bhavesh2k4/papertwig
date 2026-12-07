import { SidebarInset, SidebarProvider, SidebarTrigger } from "@papertwig/ui/components/sidebar";
import { SIDEBAR_COOKIE, sidebarOpenFromCookie } from "@papertwig/ui/lib/sidebar-state";
import { Logo } from "@papertwig/ui/marks";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { avatarSrc } from "@/lib/avatar.ts";
import { withWorkspace } from "@/lib/server.ts";
import { AppSidebar } from "./app-sidebar";

export const metadata: Metadata = { robots: { index: false } };

// App shell. Signed-out visitors go to /sign-in; a first visit creates the user's
// workspace. A layout may not re-render on client navigation, so this is a convenience,
// not the guard: every page that reads data, every Server Action and every route handler
// checks the session itself (AGENTS.md).
export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const account = await withWorkspace(async ({ user, workspace }) => ({
    // Magic-link accounts start without a name.
    name: user.name || user.email,
    workspaceName: workspace.name,
    avatar: avatarSrc(user),
  }));

  const store = await cookies();
  const defaultOpen = sidebarOpenFromCookie(store.get(SIDEBAR_COOKIE)?.value);

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar account={account} />
      <SidebarInset>
        <div className="sticky top-0 z-10 flex h-16 items-center gap-2 border-b bg-background px-4 md:px-6">
          <SidebarTrigger className="-ml-2" />
          <Link
            href="/dashboard"
            aria-label="Papertwig home"
            className="rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:hidden"
          >
            <Logo size={24} />
          </Link>
        </div>
        <div className="mx-auto grid w-full max-w-5xl content-start gap-8 px-4 py-8 md:px-8">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
