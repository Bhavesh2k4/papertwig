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
  /**
   * The builder panel's 32px, 13px select; "fit" is the Logic panel's 36px, 14px one, as
   * wide as the option it shows where the browser supports field-sizing.
   */
  compact?: boolean | "fit";
}) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <select
        data-slot="native-select"
        className={cn(
          "h-10 w-full min-w-0 appearance-none truncate rounded-lg border border-input bg-card py-1 pr-10 pl-3 pointer-coarse:h-12 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm",
          compact === true &&
            "h-8 border-input/50 pr-8 pl-2.5 text-[0.8125rem] pointer-coarse:h-11 md:text-[0.8125rem]",
          compact === "fit" &&
            "field-sizing-content h-9 rounded-sm border-input/50 py-0 pr-7 pl-2.5 text-sm pointer-coarse:h-11",
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDownIcon
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground",
          compact === true && "right-2.5 size-3.5",
          compact === "fit" && "right-2 size-3.5",
        )}
      />
    </div>
  );
}
