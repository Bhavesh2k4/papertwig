import { cn } from "@papertwig/ui/lib/utils";
import Link from "next/link";

// Testimonials' two sections (Phase 8 slice 7): the testimonials themselves (the queue) and
// the walls that show them.

const tabClass =
  "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[0.8125rem] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10";

export function TestimonialsNav({ base, current }: { base: string; current: "list" | "walls" }) {
  const tabs = [
    { key: "list", label: "Testimonials", href: base },
    { key: "walls", label: "Walls", href: `${base}/walls` },
  ] as const;
  return (
    <nav
      aria-label="Testimonials sections"
      className="flex gap-0.5 justify-self-start rounded-[9px] border border-border bg-card p-[3px]"
    >
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={current === t.key ? "page" : undefined}
          className={cn(tabClass, current === t.key && "bg-muted font-semibold text-foreground")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
