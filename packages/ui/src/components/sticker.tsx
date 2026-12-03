import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// The loud cousin of Badge: a bordered pill with a hard shadow and a tilt, for
// marketing and public pages. Render as a link with render={<a href="..." />}.
const stickerVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-2.5 rounded-full border-2 border-foreground font-semibold whitespace-nowrap text-foreground shadow-hard-sm transition-transform [a&]:hover:-translate-y-0.5 [button&]:hover:-translate-y-0.5 focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background outline-none",
  {
    variants: {
      tone: {
        paper: "bg-card",
        highlight: "bg-highlight",
        tool: "bg-tool text-tool-foreground",
        blue: "bg-blue-600 text-card",
        yellow: "bg-yellow-200",
        pink: "bg-pink-300",
        ink: "bg-foreground text-card",
      },
      size: {
        sm: "h-8 px-3 text-sm",
        default: "h-10 px-4 text-[0.9375rem]",
        lg: "h-14 px-6 text-lg",
      },
    },
    defaultVariants: { tone: "paper", size: "default" },
  },
);

function Sticker({
  className,
  tone,
  size,
  tilt = -2,
  style,
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof stickerVariants> & { tilt?: number }) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(stickerVariants({ tone, size }), className),
        style: { rotate: `${tilt}deg`, ...style },
      },
      props,
    ),
    render,
    state: { slot: "sticker" },
  });
}

export { Sticker, stickerVariants };
