import type { Figure } from "@papertwig/core/overview";
import { cn } from "@papertwig/ui/lib/utils";

const stroke = { main: "stroke-tool", second: "stroke-orange-400" };
const fill = { main: "fill-tool", second: "fill-orange-400" };

/**
 * A figure's days as a small line with a pale wash, filling its box edge to edge. Decorative:
 * the count is always written next to it. `second` is the waitlist's colour, as on the Overview.
 */
export function SparkLine({
  days,
  tone = "main",
}: {
  days: Figure["days"];
  tone?: keyof typeof stroke;
}) {
  // A few responses stay low instead of filling the box.
  const top = Math.max(4, ...days.map((v) => v ?? 0)) * 1.08;
  const points = days
    .map((v, i) => {
      const x = (i / (days.length - 1)) * 100;
      return `${x.toFixed(2)},${(100 - ((v ?? 0) / top) * 100).toFixed(2)}`;
    })
    .join("L");
  return (
    <svg
      aria-hidden
      data-tool="forms"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="block size-full overflow-visible"
    >
      <path d={`M0,100L${points}L100,100Z`} className={cn("opacity-9", fill[tone])} />
      <path
        d={`M${points}`}
        className={cn("fill-none stroke-[1.75]", stroke[tone])}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
