import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type * as React from "react";

// A full-width marketing band with rounded top corners that slides over the one above
// (the landing page's stacked look). The first section on a page sets overlap={false}.
const sectionVariants = cva("relative rounded-t-4xl py-24 sm:py-32", {
  variants: {
    tone: {
      paper: "bg-background text-foreground",
      blue: "bg-blue-600 text-card",
      yellow: "bg-yellow-200 text-foreground",
      pink: "bg-pink-300 text-foreground",
      orange: "bg-orange-500 text-foreground",
      ink: "bg-foreground text-card",
      tool: "bg-tool text-tool-foreground",
    },
    overlap: {
      true: "-mt-14 shadow-[0_-14px_36px_-14px_rgb(11_11_12/0.3)]",
      false: "",
    },
  },
  defaultVariants: { tone: "paper", overlap: true },
});

function Section({
  className,
  tone,
  overlap,
  children,
  ...props
}: React.ComponentProps<"section"> & VariantProps<typeof sectionVariants>) {
  return (
    <section
      data-slot="section"
      className={cn(sectionVariants({ tone, overlap }), className)}
      {...props}
    >
      <div className="mx-auto max-w-[80rem] px-4 sm:px-6">{children}</div>
    </section>
  );
}

export { Section, sectionVariants };
