"use client";

import { HOME_RANGES, type HomeRange } from "@papertwig/core/dashboard";
import { ChevronDownIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

// The time range inside Home's sentence. Changing it reloads Home with ?range=.
export function RangeSelect({ value }: { value: HomeRange }) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <span className="relative inline-flex items-center">
      <select
        aria-label="Time range"
        value={value}
        onChange={(e) => router.push(`${pathname}?range=${e.target.value}`)}
        className="cursor-pointer appearance-none rounded-none border-0 border-b-[1.5px] border-dashed border-input bg-transparent py-0 pr-[18px] pl-0 text-sm font-semibold text-foreground outline-none hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {HOME_RANGES.map((r) => (
          <option key={r.key} value={r.key}>
            {r.label}
          </option>
        ))}
      </select>
      <ChevronDownIcon
        aria-hidden
        strokeWidth={2.2}
        className="pointer-events-none absolute right-0.5 size-3"
      />
    </span>
  );
}
