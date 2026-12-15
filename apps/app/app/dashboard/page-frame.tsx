import type { ReactNode } from "react";
import { TopBar } from "./top-bar";

// Every dashboard page: its top bar (the breadcrumb, whose last crumb is the h1, and the
// page's actions), then the page in one centred column, so moving between pages nothing
// jumps. Loading and error states use it too, so the bar never disappears.
export function PageFrame({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <TopBar actions={actions} />
      <div className="mx-auto grid w-full max-w-[1120px] content-start gap-6 px-4 pt-6 pb-16 md:px-8 md:pt-8">
        {children}
      </div>
    </>
  );
}
