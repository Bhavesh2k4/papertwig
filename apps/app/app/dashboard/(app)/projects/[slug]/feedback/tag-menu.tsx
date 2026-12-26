"use client";

import { type IdeaFilters, ideasHref } from "@papertwig/core/idea-board";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { cn } from "@papertwig/ui/lib/utils";
import { ChevronDownIcon } from "lucide-react";
import { useRouter } from "next/navigation";

/** Ideas of one tag: the visitor picks it when they suggest the idea. */
export function TagMenu({
  base,
  filters,
  tags,
  className,
}: {
  base: string;
  filters: IdeaFilters;
  tags: { id: string; name: string }[];
  className: string;
}) {
  const router = useRouter();
  const name = tags.find((t) => t.id === filters.tag)?.name;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(className, "cursor-pointer", name && "font-medium text-foreground")}
      >
        <span className="max-w-32 truncate">{name ?? "All tags"}</span>
        <ChevronDownIcon aria-hidden className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-96 w-48">
        <DropdownMenuRadioGroup
          value={name ? (filters.tag ?? "") : ""}
          onValueChange={(v: string) =>
            router.push(
              ideasHref(base, { ...filters, page: undefined, tag: v === "" ? undefined : v }),
              { scroll: false },
            )
          }
        >
          <DropdownMenuRadioItem value="">All tags</DropdownMenuRadioItem>
          {tags.map((t) => (
            <DropdownMenuRadioItem key={t.id} value={t.id}>
              <span className="truncate">{t.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
