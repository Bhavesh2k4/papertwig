"use client";

import { buttonVariants } from "@papertwig/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { cn } from "@papertwig/ui/lib/utils";
import { Columns3Icon } from "lucide-react";
import { useEffect, useState } from "react";
import type { Column } from "./responses-table";

/** The columns this browser hides on this form's table, kept for the next visit. */
export function useHiddenColumns(formId: string) {
  const key = `responses-hidden:${formId}`;
  const [hidden, setHidden] = useState<readonly string[]>([]);
  useEffect(() => {
    try {
      const kept: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(kept)) setHidden(kept.filter((id) => typeof id === "string"));
    } catch {
      // Storage off or not ours: every column shows.
    }
  }, [key]);
  const change = (next: readonly string[]) => {
    setHidden(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Kept for this visit only.
    }
  };
  return [hidden, change] as const;
}

export function ColumnsMenu({
  columns,
  hidden,
  onChange,
}: {
  columns: readonly Column[];
  hidden: readonly string[];
  onChange: (hidden: readonly string[]) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-sm:order-2")}
      >
        <Columns3Icon aria-hidden /> <span className="max-sm:sr-only">Columns</span>
        <span className="text-muted-foreground tabular-nums">
          {columns.filter((c) => !hidden.includes(c.id)).length}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-96 w-72 overflow-y-auto">
        {columns.map((c) => (
          <DropdownMenuCheckboxItem
            key={c.id}
            checked={!hidden.includes(c.id)}
            closeOnClick={false}
            onCheckedChange={(on) =>
              onChange(on ? hidden.filter((id) => id !== c.id) : [...hidden, c.id])
            }
          >
            <span className="truncate">{c.name}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
