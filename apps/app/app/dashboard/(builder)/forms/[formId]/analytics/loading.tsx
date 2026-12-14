import { Skeleton } from "@papertwig/ui/components/skeleton";

// Shown while the analytics load (the form's top bar comes with the page).
export default function AnalyticsLoading() {
  return (
    <div
      className="mx-auto grid w-full max-w-6xl gap-6 px-4 pt-20 pb-16 md:px-6 xl:px-10"
      aria-busy="true"
    >
      <span className="sr-only" role="status">
        Loading
      </span>
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
