import { Skeleton } from "@papertwig/ui/components/skeleton";

// Shown while a waitlist loads (the form's top bar comes with the page).
export default function WaitlistLoading() {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pt-6 pb-16 md:px-8 md:pt-8" aria-busy="true">
      <span className="sr-only" role="status">
        Loading
      </span>
      <Skeleton className="h-96 w-full" />
    </div>
  );
}
