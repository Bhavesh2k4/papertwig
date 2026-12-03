"use client";

import { contrastRatio } from "@papertwig/ui/contrast";
import { useEffect, useState } from "react";

// Reads the live token values so the page shows what the browser actually uses.
const neutrals = [
  ["background", "foreground"],
  ["card", "foreground"],
  ["muted", "muted-foreground"],
  ["primary", "primary-foreground"],
  ["highlight", "foreground"],
  ["destructive", "card"],
  ["border", "background"],
  ["input", "background"],
] as const;

const scales = ["blue", "yellow", "pink", "orange"] as const;
const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const;

function useTokens(names: readonly string[]) {
  const [values, setValues] = useState<Record<string, string>>({});
  const key = names.join(",");
  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    setValues(
      Object.fromEntries(
        key.split(",").map((name) => [name, style.getPropertyValue(`--${name}`).trim()]),
      ),
    );
  }, [key]);
  return values;
}

export function Swatches() {
  const values = useTokens(neutrals.flat());
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {neutrals.map(([bg, fg]) => {
        const a = values[bg];
        const b = values[fg];
        const ratio = a && b ? contrastRatio(a, b).toFixed(2) : "…";
        return (
          <li key={bg} className="overflow-hidden rounded-xl border-2 border-foreground bg-card">
            <div
              className="h-12 border-b-2 border-foreground"
              style={{ background: `var(--${bg})` }}
            />
            <div className="p-2.5 text-xs">
              <p className="font-semibold">--{bg}</p>
              <p className="text-muted-foreground">
                {a ?? "…"} · {ratio}:1 with --{fg}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// One row per colour family. Each chip shows its best text colour (ink or white) and
// that ratio, so it is clear which steps can carry text.
export function Scales() {
  const values = useTokens([
    "foreground",
    "card",
    ...scales.flatMap((s) => steps.map((n) => `${s}-${n}`)),
  ]);
  const ink = values.foreground;
  const white = values.card;
  return (
    <div className="grid gap-4">
      {scales.map((scale) => (
        <div key={scale} className="grid gap-1.5">
          <p className="font-semibold capitalize">{scale}</p>
          <ul className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
            {steps.map((step) => {
              const hex = values[`${scale}-${step}`];
              const onInk = hex && ink ? contrastRatio(hex, ink) : 0;
              const onWhite = hex && white ? contrastRatio(hex, white) : 0;
              const useInk = onInk >= onWhite;
              return (
                <li
                  key={step}
                  className="grid h-16 content-between rounded-lg p-1.5 text-[0.6875rem] leading-tight"
                  style={{
                    background: `var(--${scale}-${step})`,
                    color: useInk ? "var(--foreground)" : "var(--card)",
                  }}
                >
                  <span className="font-semibold">{step}</span>
                  <span>{hex ? `${Math.max(onInk, onWhite).toFixed(1)}:1` : "…"}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
