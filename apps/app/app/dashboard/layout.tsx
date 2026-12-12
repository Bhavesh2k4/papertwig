import type { Metadata } from "next";

export const metadata: Metadata = { robots: { index: false } };

// Every dashboard page. The shell with the sidebar is (app)/layout.tsx; the form builder
// and its responses fill the screen from (builder)/layout.tsx (builder refresh). Neither
// is the guard: every page, Server Action and route handler checks the session itself.
export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
