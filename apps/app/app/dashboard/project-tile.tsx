import { cn } from "@papertwig/ui/lib/utils";

// A project's first letter on a pale tint. The tint comes from the project's id, so it
// stays when the project is renamed. Decorative: the name is always written next to it.
const TINTS = [
  "bg-success-soft text-success",
  "bg-blue-100 text-blue-800",
  "bg-pink-100 text-pink-800",
  "bg-orange-100 text-orange-800",
  "bg-yellow-100 text-yellow-800",
  "bg-muted text-foreground",
] as const;

function tint(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length] ?? TINTS[0];
}

export function ProjectTile({
  id,
  name,
  className,
}: {
  id: string;
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-md text-[0.625rem] font-semibold uppercase",
        tint(id),
        className,
      )}
    >
      {[...name.trim()][0] ?? "?"}
    </span>
  );
}
