import { cn } from "@papertwig/ui/lib/utils";
import Link from "next/link";

// Switches between a form's builder and its responses. Links, not tabs: each is its own
// page and address.
export function FormNav({ formId, current }: { formId: string; current: "builder" | "responses" }) {
  const items = [
    { key: "builder", label: "Builder", href: `/dashboard/forms/${formId}` },
    { key: "responses", label: "Responses", href: `/dashboard/forms/${formId}/responses` },
  ] as const;
  return (
    <nav
      aria-label="Form"
      className="flex w-fit gap-0.5 rounded-[9px] border border-border bg-card p-[3px]"
    >
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={item.key === current ? "page" : undefined}
          className={cn(
            "rounded-md px-3 py-1.5 text-[0.8125rem] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring",
            item.key === current && "bg-muted font-semibold text-foreground",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
