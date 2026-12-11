import { cn } from "@papertwig/ui/lib/utils";

// "Live" or "Draft" with a dot; the word carries the meaning, the dot is decoration.
export function StatusDot({ live }: { live: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[0.8125rem]",
        !live && "text-subtle-foreground",
      )}
    >
      <i
        aria-hidden
        className={cn("inline-block size-[7px] rounded-full", live ? "bg-live" : "bg-input")}
      />
      {live ? "Live" : "Draft"}
    </span>
  );
}
