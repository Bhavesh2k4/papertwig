// The walls' few icons (Phase 8 slices 7 and 8), drawn inline as the pages Worker's other
// pages do: it has no icon library. Lucide's shapes (ISC), decorative only.

type Props = { className?: string };
const stroke = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function StarIcon({ className, filled }: Props & { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      {...stroke}
      fill={filled ? "currentColor" : "none"}
    >
      <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
    </svg>
  );
}

export function ArrowUpRightIcon({ className }: Props) {
  return (
    <svg aria-hidden="true" className={className} {...stroke}>
      <path d="M7 7h10v10" />
      <path d="M7 17 17 7" />
    </svg>
  );
}

export function ChevronLeftIcon({ className }: Props) {
  return (
    <svg aria-hidden="true" className={className} {...stroke}>
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

export function ChevronRightIcon({ className }: Props) {
  return (
    <svg aria-hidden="true" className={className} {...stroke}>
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

export function PlayIcon({ className }: Props) {
  return (
    <svg aria-hidden="true" className={className} {...stroke} fill="currentColor">
      <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />
    </svg>
  );
}
