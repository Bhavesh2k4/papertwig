import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";
import type * as React from "react";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "field-hover h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 py-1 text-base transition-colors outline-none pointer-coarse:h-12 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-(length:--field-ring) focus-visible:ring-(color:--field-glow) disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-invalid:border-destructive aria-invalid:ring-(length:--field-ring) aria-invalid:ring-(color:--field-error) md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
