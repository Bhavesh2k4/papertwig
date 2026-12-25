import type { Question } from "@papertwig/core";
import { cn } from "@papertwig/ui/lib/utils";
import { TYPE_ICONS, typeTile } from "../builder/type-icons";

/** A question type's icon on its group's colour, as in the builder. */
export function TypeTile({ type, className }: { type: Question["type"]; className?: string }) {
  const Icon = TYPE_ICONS[type];
  return (
    <span
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-[4px]",
        typeTile(type),
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
    </span>
  );
}
