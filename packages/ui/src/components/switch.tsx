"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "cn";

function Switch({
  className,
  size = "default",
  ...props
}: SwitchPrimitive.Root.Props & {
  /** "xs": the builder panel's flat 32 by 18px switch (owner's builder mockups). */
  size?: "xs" | "sm" | "default";
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "peer group/switch focus-control relative inline-flex shrink-0 items-center rounded-full border border-foreground transition-all group-has-[:focus-visible]/field-label:border-transparent after:absolute after:-inset-x-3 after:-inset-y-2 aria-invalid:border-destructive aria-invalid:ring-1 aria-invalid:ring-destructive data-[size=default]:h-6 data-[size=default]:w-11 data-[size=sm]:h-5 data-[size=sm]:w-9 data-checked:bg-tool data-unchecked:bg-muted data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[size=xs]:h-[18px] data-[size=xs]:w-8 data-[size=xs]:border-0 data-[size=xs]:data-checked:bg-foreground data-[size=xs]:data-unchecked:bg-input",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none mx-0.5 block rounded-full border border-foreground bg-card transition-transform group-data-[size=default]/switch:size-4.5 group-data-[size=sm]/switch:size-3.5 group-data-[size=default]/switch:data-checked:translate-x-5 group-data-[size=sm]/switch:data-checked:translate-x-4 group-data-[size=default]/switch:data-unchecked:translate-x-0 group-data-[size=sm]/switch:data-unchecked:translate-x-0 group-data-[size=xs]/switch:size-3.5 group-data-[size=xs]/switch:border-0 group-data-[size=xs]/switch:shadow-[0_1px_2px_rgb(0_0_0/0.2)] group-data-[size=xs]/switch:data-checked:translate-x-[0.875rem] group-data-[size=xs]/switch:data-unchecked:translate-x-0"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
