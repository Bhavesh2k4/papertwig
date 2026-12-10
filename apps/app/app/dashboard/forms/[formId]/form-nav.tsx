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
    <nav aria-label="Form" className="flex w-fit gap-1 rounded-full bg-muted p-1">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={item.key === current ? "page" : undefined}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring",
            item.key === current && "bg-background text-foreground shadow-sm",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
