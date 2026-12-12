import { Skeleton } from "@papertwig/ui/components/skeleton";

// Shown while a dashboard page loads; the sidebar and the top bar (with the page's name)
// stay in place.
export default function DashboardLoading() {
  return (
    <div className="grid gap-8" aria-busy="true">
      <span className="sr-only" role="status">
        Loading
      </span>
      <Skeleton className="h-5 w-72 max-w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
