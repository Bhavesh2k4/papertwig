import type { FormTemplate } from "@papertwig/core/form-templates";
import { cn } from "@papertwig/ui/lib/utils";
import { FileTextIcon, ListOrderedIcon } from "lucide-react";

// What each template card says (forms-empty mockup). The empty state shows them as buttons
// that open "New form" with one picked; the dialog shows them as radios.
export const TEMPLATE_CARDS: readonly {
  template: FormTemplate;
  title: string;
  description: string;
}[] = [
  { template: "blank", title: "Blank form", description: "Add your own questions" },
  { template: "waitlist", title: "Waitlist", description: "Email and name, ready to share" },
];

// data-tool is set here because the dialog renders outside the page's tool area.
export function TemplateIcon({ template }: { template: FormTemplate }) {
  const Icon = template === "waitlist" ? ListOrderedIcon : FileTextIcon;
  return (
    <span
      data-tool="forms"
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-[9px]",
        template === "waitlist" ? "bg-tool-soft text-tool-ink" : "bg-muted",
      )}
    >
      <Icon aria-hidden className="size-5" />
    </span>
  );
}

export function TemplateText({ title, description }: { title: string; description: string }) {
  return (
    <span>
      <span className="block text-sm font-semibold">{title}</span>
      <span className="mt-0.5 block text-[0.8125rem] text-subtle-foreground">{description}</span>
    </span>
  );
}
