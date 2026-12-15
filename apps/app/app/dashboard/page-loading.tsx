import { Skeleton } from "@papertwig/ui/components/skeleton";
import { PageFrame } from "./page-frame";

// Shown while a dashboard page loads; the sidebar and the top bar stay in place. Each
// loading.tsx sits below the layouts that check access (projects/[slug]/layout.tsx), so a
// notFound() there is still a 404: vinext, like Next.js, can only set the status for what
// is thrown above every loading boundary.
export function PageSkeleton() {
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

/** A whole page loading: its top bar, then the skeleton. */
export function PageLoading() {
  return (
    <PageFrame>
      <PageSkeleton />
    </PageFrame>
  );
}
