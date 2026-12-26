"use client";

import { cn } from "cn";
import { PauseIcon, PlayIcon } from "lucide-react";
import { Children, type ReactNode, useState } from "react";
import { ROUND_BUTTON } from "./round-button";

// Rows (Phase 10): the cards slide slowly sideways in a loop, two rows in opposite directions
// once there are enough. They stop while pointed at or holding the focus, and by a button
// (moving content needs one). With reduced motion nothing moves: the row scrolls by hand.
// The loop needs its cards again behind themselves; those copies are hidden from screen
// readers, can't be pressed, and aren't there with reduced motion. Fewer than MOVES cards
// would show the same person beside themselves, so they stand still.

const MOVES = 4;
const TWO_ROWS = 8;
/** Cards in one turn of the loop, at least: wider than any window. */
const TURN = 8;
const SECONDS_A_CARD = 9;

export function WallRows({ label, children }: { label: string; children: ReactNode }) {
  const [paused, setPaused] = useState(false);
  const cards = Children.toArray(children);
  if (cards.length < MOVES) {
    return (
      <ul className="flex flex-wrap justify-center gap-4" aria-label="Testimonials">
        {cards.map((card, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the cards are fixed for the page
          <li key={i} className={CARD}>
            {card}
          </li>
        ))}
      </ul>
    );
  }
  const rows =
    cards.length < TWO_ROWS
      ? [cards]
      : [cards.filter((_, i) => i % 2 === 0), cards.filter((_, i) => i % 2 === 1)];
  return (
    // As wide as the page or frame around it, past their margins.
    <section aria-label={label} className="@container mx-[calc(50%-50cqw)] grid gap-4">
      {rows.map((row, i) => (
        <Row
          // biome-ignore lint/suspicious/noArrayIndexKey: the rows are fixed for the page
          key={i}
          label={rows.length > 1 ? `Testimonials, row ${i + 1}` : "Testimonials"}
          cards={row}
          back={i === 1}
          paused={paused}
        />
      ))}
      <button
        type="button"
        className={cn(ROUND_BUTTON, "mr-4 ml-auto motion-reduce:hidden")}
        onClick={() => setPaused(!paused)}
        aria-label={paused ? "Move the testimonials" : "Stop the testimonials moving"}
      >
        {paused ? (
          <PlayIcon aria-hidden className="size-5" />
        ) : (
          <PauseIcon aria-hidden className="size-5" />
        )}
      </button>
    </section>
  );
}

const CARD = "grid w-[17.5rem] shrink-0 @min-[37rem]:w-[21.25rem]";
const LIST = "flex gap-4 pr-4";

function Row({
  label,
  cards,
  back,
  paused,
}: {
  label: string;
  cards: ReactNode[];
  back: boolean;
  paused: boolean;
}) {
  const repeats = Math.ceil(TURN / cards.length);
  const items = cards.map((card, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the cards are fixed for the page
    <li key={i} className={CARD}>
      {card}
    </li>
  ));
  return (
    <div className="overflow-x-hidden motion-reduce:overflow-x-auto motion-reduce:pb-2">
      <div
        className="wall-row flex w-max"
        data-paused={paused || undefined}
        style={{
          animationDuration: `${cards.length * repeats * SECONDS_A_CARD}s`,
          animationDirection: back ? "reverse" : "normal",
        }}
      >
        <ul aria-label={label} className={LIST}>
          {items}
        </ul>
        {/* Two whole turns, so that moving by half of it all ends where it began. */}
        {Array.from({ length: repeats * 2 - 1 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: copies, all alike
          <ul key={i} aria-hidden inert className={cn(LIST, "motion-reduce:hidden")}>
            {items}
          </ul>
        ))}
      </div>
    </div>
  );
}
