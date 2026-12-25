import { Skeleton } from "@papertwig/ui/components/skeleton";

// Shown while the analytics load (the form's top bar comes with the page).
export default function AnalyticsLoading() {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pt-20 pb-16 md:px-8" aria-busy="true">
      <span className="sr-only" role="status">
        Loading
      </span>
      <Skeleton className="h-[32rem] w-full rounded-sm" />
    </div>
  );
}
