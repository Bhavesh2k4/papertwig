"use client";

// shadcn calendar (base-nova), trimmed to picking one day: no ranges or week numbers.
import { buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "cn";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type * as React from "react";
import { DayPicker, getDefaultClassNames } from "react-day-picker";

function Chevron({
  className,
  orientation,
}: {
  className?: string;
  orientation?: "up" | "down" | "left" | "right";
}) {
  const Icon =
    orientation === "left"
      ? ChevronLeftIcon
      : orientation === "right"
        ? ChevronRightIcon
        : ChevronDownIcon;
  return <Icon className={cn("size-4", className)} aria-hidden />;
}

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  components,
  ...props
}: React.ComponentProps<typeof DayPicker>) {
  const d = getDefaultClassNames();
  const nav = cn(
    buttonVariants({ variant: "ghost", size: "icon" }),
    "size-(--cell-size) p-0 select-none aria-disabled:opacity-50",
  );

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("group/calendar bg-card p-2 [--cell-size:--spacing(10)]", className)}
      captionLayout={captionLayout}
      classNames={{
        root: cn("w-fit", d.root),
        months: cn("relative flex flex-col gap-4", d.months),
        month: cn("flex w-full flex-col gap-4", d.month),
        nav: cn("absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1", d.nav),
        button_previous: cn(nav, d.button_previous),
        button_next: cn(nav, d.button_next),
        month_caption: cn(
          "flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)",
          d.month_caption,
        ),
        dropdowns: cn(
          "flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium",
          d.dropdowns,
        ),
        dropdown_root: cn(
          "relative rounded-md border-2 border-input has-focus-visible:border-ring",
          d.dropdown_root,
        ),
        dropdown: cn("absolute inset-0 bg-popover opacity-0", d.dropdown),
        caption_label: cn(
          "font-medium select-none",
          captionLayout === "label"
            ? "text-sm"
            : "flex h-8 items-center gap-1 rounded-md pr-1 pl-2 text-sm [&>svg]:size-3.5 [&>svg]:text-muted-foreground",
          d.caption_label,
        ),
        month_grid: cn("w-full border-collapse", d.month_grid),
        weekdays: cn("flex", d.weekdays),
        weekday: cn(
          "flex-1 rounded-md text-[0.8rem] font-normal text-muted-foreground select-none",
          d.weekday,
        ),
        week: cn("mt-1 flex w-full", d.week),
        day: cn(
          "group/day relative aspect-square h-full w-full p-0 text-center select-none",
          d.day,
        ),
        today: cn("rounded-full bg-muted text-foreground", d.today),
        outside: cn("text-muted-foreground aria-selected:text-muted-foreground", d.outside),
        disabled: cn("text-muted-foreground opacity-50", d.disabled),
        hidden: cn("invisible", d.hidden),
        day_button: cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "size-(--cell-size) font-normal aria-selected:bg-tool aria-selected:text-tool-foreground aria-selected:border-foreground",
          d.day_button,
        ),
        ...classNames,
      }}
      components={{ Chevron, ...components }}
      {...props}
    />
  );
}

export { Calendar };
