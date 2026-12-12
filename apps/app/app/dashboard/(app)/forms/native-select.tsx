import { cn } from "@papertwig/ui/lib/utils";
import { ChevronDownIcon } from "lucide-react";
import type * as React from "react";

// A styled native <select>: keyboard and screen-reader behaviour come from the browser,
// which suits the builder's many small menus. Matches the Input component's look.
export function NativeSelect({
  className,
  children,
  compact,
  ...props
}: React.ComponentProps<"select"> & {
  /** The builder panel's 32px, 13px select. */
  compact?: boolean;
}) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <select
        data-slot="native-select"
        className={cn(
          "h-10 w-full min-w-0 appearance-none truncate rounded-lg border border-input bg-card py-1 pr-10 pl-3 pointer-coarse:h-12 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm",
          compact &&
            "h-8 border-input/50 pr-8 pl-2.5 text-[0.8125rem] pointer-coarse:h-11 md:text-[0.8125rem]",
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDownIcon
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground",
          compact && "right-2.5 size-3.5",
        )}
      />
    </div>
  );
}
