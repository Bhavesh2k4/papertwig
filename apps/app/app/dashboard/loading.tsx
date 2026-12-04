import { Skeleton } from "@papertwig/ui/components/skeleton";

// Shown while a dashboard page loads; the sidebar stays in place.
export default function DashboardLoading() {
  return (
    <div className="grid gap-8" aria-busy="true">
      <span className="sr-only" role="status">
        Loading
      </span>
      <div className="grid gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
