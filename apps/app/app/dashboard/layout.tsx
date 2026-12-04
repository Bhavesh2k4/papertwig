import { SidebarInset, SidebarProvider, SidebarTrigger } from "@papertwig/ui/components/sidebar";
import { SIDEBAR_COOKIE, sidebarOpenFromCookie } from "@papertwig/ui/lib/sidebar-state";
import { Logo } from "@papertwig/ui/marks";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppSidebar } from "./app-sidebar";

export const metadata: Metadata = { robots: { index: false } };

// App shell (Phase 1 slice 4). No sign-in exists yet, so the dashboard is a 404 in
// production until Phase 2 puts the session check here (owner, 2026-12-04).
export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (process.env.NODE_ENV === "production") notFound();

  const store = await cookies();
  const defaultOpen = sidebarOpenFromCookie(store.get(SIDEBAR_COOKIE)?.value);

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar />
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
