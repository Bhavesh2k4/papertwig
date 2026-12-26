import { cn } from "@papertwig/ui/lib/utils";
import Link from "next/link";

// Testimonials' sections, as words over a line: the testimonials themselves, the page that
// collects them, the invites to it, and the walls that show them.

export function TestimonialsNav({
  base,
  current,
}: {
  base: string;
  current: "list" | "collect" | "invites" | "walls";
}) {
  const tabs = [
    { key: "list", label: "Testimonials", href: base },
    { key: "collect", label: "Collect", href: `${base}/collect` },
    { key: "invites", label: "Invites", href: `${base}/invites` },
    { key: "walls", label: "Walls", href: `${base}/walls` },
  ] as const;
  return (
    <nav aria-label="Testimonials sections" className="flex gap-6 border-b border-border">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={current === t.key ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 border-transparent pb-2.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:pt-2.5",
            current === t.key && "border-foreground font-semibold text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
