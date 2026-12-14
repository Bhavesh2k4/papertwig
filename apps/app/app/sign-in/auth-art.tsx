import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon } from "lucide-react";

// The tile at the top of the sign-in card (owner's sign-in design): three paper sheets on a
// dotted wash. Once the link is sent, the front sheet lifts and gets a green seal. It
// shrinks on short windows and is left out on very short ones, so the card fits.
export function SheetsTile({ sent }: { sent: boolean }) {
  return (
    <div
      aria-hidden
      className="relative h-42 overflow-hidden rounded-[18px] bg-muted bg-[radial-gradient(color-mix(in_oklch,var(--foreground)_9%,transparent)_1px,transparent_1.3px)] bg-size-[16px_16px] short:h-26 tiny:hidden"
    >
      <div className="absolute top-0 left-1/2 h-42 w-[300px] -translate-x-1/2 origin-top short:scale-[0.62]">
        <Sheet className="top-[22px] left-[44px] -rotate-11" delay={300} back>
          <Bar className="h-1.5 w-1/2 bg-input/45" />
          <Bar className="w-full" />
          <Bar className="w-[88%]" />
          <Bar className="w-[96%]" />
          <Bar className="w-[60%]" />
        </Sheet>
        <Sheet className="top-3 left-[146px] rotate-9" delay={380} back>
          <Bar className="h-1.5 w-[42%] bg-input/45" />
          <Bar className="w-full" />
          <Bar className="w-[82%]" />
          <Bar className="w-full" />
          <Bar className="w-[90%]" />
        </Sheet>
        <Sheet
          className={cn(
            "top-[18px] left-[94px] transition-transform duration-800 ease-spring",
            sent ? "-translate-y-2 rotate-1" : "-rotate-2",
          )}
          delay={460}
        >
          <div className="flex items-center gap-1.5">
            <div className="size-3 rounded-[4px] bg-foreground" />
            <Bar className="h-1.5 w-12 bg-foreground" />
          </div>
          <div className="h-0.5" />
          <Bar className="w-full" />
          <Bar className="w-[92%]" />
          <div className="flex items-center gap-1">
            <Bar className="w-[36%]" />
            <div className="h-[9px] w-[44%] rounded-[3px] bg-success/20" />
          </div>
          <Bar className="w-[70%]" />
          <div
            className={cn(
              "absolute -top-[9px] -right-[9px] flex size-[26px] items-center justify-center rounded-full border-2 border-card bg-success text-primary-foreground transition-[opacity,scale] delay-250 duration-600 ease-spring",
              sent ? "scale-100 opacity-100" : "scale-30 opacity-0",
            )}
          >
            <CheckIcon className="size-3" strokeWidth={3} />
          </div>
        </Sheet>
      </div>
    </div>
  );
}

function Sheet({
  className,
  delay,
  back = false,
  children,
}: {
  className: string;
  delay: number;
  back?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("absolute", className)}>
      <div
        className={cn(
          "relative flex h-36 w-28 animate-rise flex-col gap-[7px] rounded-[10px] p-3.5 shadow-auth-sheet",
          back ? "bg-background" : "bg-card",
        )}
        style={{ animationDelay: `${delay}ms` }}
      >
        {children}
      </div>
    </div>
  );
}

function Bar({ className }: { className: string }) {
  return <div className={cn("h-[5px] shrink-0 rounded-[3px] bg-border", className)} />;
}
