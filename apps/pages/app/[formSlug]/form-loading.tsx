"use client";

import { Logo } from "@papertwig/ui/marks";
import { useEffect, useState } from "react";

// The loading screen (owner's spec, 2026-12-26): a sheet of paper over the form while it loads,
// its progress a line along a torn edge, then torn in two along that line. It is in the server's
// HTML, so it is there from the first paint, embedded too; globals.css holds the look and lifts
// it after 5s where no script runs. Readers never hear of it: the form is under it all along.

/** From the click on the link, so a fast load is a sheet torn and not a flash. */
const MIN_MS = 1100;
/** The tear in globals.css. */
const RIP_MS = 550;

/** The tear's height across the screen, in percent. Fixed: the server and browser must agree. */
const HEIGHTS = [
  61.8, 63.4, 62.1, 62.9, 61.2, 63.8, 62.4, 61.5, 63.1, 62.6, 61.1, 63.5, 62.2, 62.8, 61.4, 63.9,
  62, 63, 61.3, 62.7, 61.9, 63.6, 62.3, 61.6, 63.2, 61, 62.9, 62.1, 63.7, 61.7, 63, 61.4, 62.6,
];
const EDGE = HEIGHTS.map((y, i) => [(i * 100) / (HEIGHTS.length - 1), y] as const);
const points = (edge: readonly (readonly [number, number])[]) =>
  edge.map(([x, y]) => `${x}% ${y}%`).join(", ");
const UPPER = `polygon(0% 0%, 100% 0%, ${points([...EDGE].reverse())})`;
const LOWER = `polygon(${points(EDGE)}, 100% 100%, 0% 100%)`;
const LINE = `M${EDGE.map(([x, y]) => `${x} ${y}`).join("L")}`;

function TornLine({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <path d={LINE} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * `image`, the owner's own logo (paid plans), takes the place of ours. With "Made with papertwig"
 * off and no logo of their own, the paper is blank.
 */
export function FormLoading({ badge, image }: { badge: boolean; image: string | undefined }) {
  const [phase, setPhase] = useState<"loading" | "ripping" | "gone">("loading");
  useEffect(() => {
    const wait = Math.max(0, MIN_MS - performance.now());
    const rip = setTimeout(() => setPhase("ripping"), wait);
    const gone = setTimeout(() => setPhase("gone"), wait + RIP_MS);
    return () => {
      clearTimeout(rip);
      clearTimeout(gone);
    };
  }, []);
  if (phase === "gone") return null;
  return (
    <div aria-hidden data-phase={phase} className="form-loading">
      <div className="form-loading-half form-loading-upper">
        <div className="form-loading-paper" style={{ clipPath: UPPER }}>
          {image ? (
            <img src={image} alt="" fetchPriority="high" className="form-loading-image" />
          ) : badge ? (
            <div className="form-loading-name">
              <Logo size={34} />
              <span>pitcher forms</span>
            </div>
          ) : null}
        </div>
        <TornLine className="form-loading-edge" />
      </div>
      <div className="form-loading-half form-loading-lower">
        <div className="form-loading-paper" style={{ clipPath: LOWER }} />
        <TornLine className="form-loading-edge" />
      </div>
      <TornLine className="form-loading-progress" />
    </div>
  );
}
