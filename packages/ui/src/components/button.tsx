import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { ArrowRightIcon } from "lucide-react";

// Quiet 8px buttons, ink for the main action (docs/design/ui-refresh/). 36px tall, 44px on
// touch screens. size="xl" is the loud marketing call to action.
const buttonStyles = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-[0.8125rem] font-semibold whitespace-nowrap transition-[background-color,border-color,color] outline-none select-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/85",
        highlight: "bg-highlight text-foreground hover:bg-highlight/85",
        tool: "bg-tool text-tool-foreground hover:bg-tool/85",
        outline:
          "border-border bg-card text-foreground hover:border-foreground aria-expanded:border-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_6%)] aria-expanded:bg-secondary",
        ghost: "hover:bg-muted hover:text-foreground aria-expanded:bg-muted",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/15 focus-visible:ring-destructive",
        link: "rounded-md text-tool-ink underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-9 gap-1.5 px-3.5 pointer-coarse:h-11 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "h-7 gap-1 rounded-md px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-3 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-12 gap-2.5 px-6 text-[0.9375rem]",
        xl: "h-[4.25rem] gap-3.5 rounded-full px-8 text-xl shadow-lift has-data-[slot=button-arrow]:pr-3.5",
        icon: "size-9 pointer-coarse:size-11",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 pointer-coarse:size-11",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

// The yellow circle with an arrow that ends big call-to-action buttons.
function ButtonArrow({ className }: { className?: string }) {
  return (
    <span
      data-slot="button-arrow"
      aria-hidden
      className={cn(
        "inline-flex size-[2.6em] items-center justify-center rounded-full bg-highlight text-foreground [&_svg]:size-[1.1em]!",
        className,
      )}
    >
      <ArrowRightIcon strokeWidth={2.6} />
    </span>
  );
}

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonStyles>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonStyles({ variant, size, className }))}
      {...props}
    />
  );
}

// Button classes for elements that are not buttons, such as links (Base UI: links keep their
// own semantics, so style the <a> rather than render it through Button). Merged with cn, so
// a variant's border or colour wins over the base's.
function buttonVariants(props?: Parameters<typeof buttonStyles>[0]) {
  return cn(buttonStyles(props));
}

export { Button, ButtonArrow, buttonVariants };
