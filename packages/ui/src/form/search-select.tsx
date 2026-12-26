"use client";

// A list to pick one from by typing part of its name: long dropdowns, countries and phone codes.
// Loaded only on forms that have one (ARCHITECTURE.md, performance budgets).
import { Combobox } from "@base-ui/react/combobox";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon, ChevronDownIcon, SearchIcon } from "lucide-react";
import { useMemo } from "react";
import { lineTrigger } from "./stage";
import { usePopupTheme } from "./theme";

/** `code`, a phone code, is found by the search too, and never cut short like a long name. */
type Item = { value: string; label: string; code?: string };
const full = (i: Item) => (i.code ? `${i.label} ${i.code}` : i.label);

export default function SearchSelect({
  items,
  value,
  onChange,
  placeholder,
  search,
  className,
  ...aria
}: {
  items: readonly Item[];
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder: string;
  /** What the search box is called: "Search countries". */
  search: string;
  className?: string;
  id: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string | undefined;
  "aria-invalid"?: true | undefined;
}) {
  const theme = usePopupTheme();
  const list = useMemo(
    () =>
      Combobox.createItems([...items], {
        getValue: (i: Item) => i.value,
        getLabel: full,
      }),
    [items],
  );
  const picked = items.find((i) => i.value === value);
  return (
    <Combobox.Root
      items={list}
      value={value}
      onValueChange={(v) => onChange(v)}
      // Enter takes the first match.
      autoHighlight
    >
      <Combobox.Trigger {...aria} className={cn(lineTrigger, className)}>
        <span className="flex min-w-0 flex-1 gap-1.5 text-left">
          <span className="truncate">{picked?.label ?? placeholder}</span>
          {picked?.code ? <span>{picked.code}</span> : null}
        </span>
        <ChevronDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner align="start" sideOffset={4} className="isolate z-50">
          <Combobox.Popup
            aria-label={search}
            style={theme}
            className="customer-look flex max-h-[min(22rem,var(--available-height))] w-(--anchor-width) min-w-64 max-w-(--available-width) flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-float"
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-3">
              <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <Combobox.Input
                placeholder={search}
                className="h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
            </div>
            <Combobox.Empty>
              <p className="px-3 py-4 text-sm text-muted-foreground">Nothing matches.</p>
            </Combobox.Empty>
            <Combobox.List className="min-h-0 overflow-y-auto overscroll-contain p-1 empty:p-0">
              {(item: Item) => (
                <Combobox.Item
                  key={item.value}
                  value={item.value}
                  className="flex min-h-9 cursor-default items-center gap-2 rounded-lg py-1.5 pr-2 pl-2.5 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground pointer-coarse:min-h-11"
                >
                  <span className="min-w-0 flex-1 wrap-break-word">{full(item)}</span>
                  <Combobox.ItemIndicator>
                    <CheckIcon aria-hidden className="size-4" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
