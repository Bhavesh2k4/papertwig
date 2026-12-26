"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Children, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

// A carousel wall (Phase 8 slice 7): one row that scrolls sideways, snapping to each card,
// with Previous and Next buttons. Swipe and the keyboard work too (the row takes focus and
// scrolls with the arrow keys). No autoplay (owner, 2026-12-23): nothing moves unless the
// visitor moves it. Without JavaScript the row still scrolls; the buttons do nothing. At
// either end a button is marked unavailable rather than disabled, so it keeps focus. The row
// is `relative`, so the cards' screen-reader text (absolutely placed) stays inside it
// rather than widening the page.

const BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-full border border-border bg-card text-card-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:opacity-40";

export function WallCarousel({ label, children }: { label: string; children: ReactNode }) {
  const row = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState({ start: true, end: false });
  const slides = Children.toArray(children);

  const update = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setAt({ start: el.scrollLeft <= 1, end: el.scrollLeft >= max - 1 });
  }, []);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      resize.disconnect();
    };
  }, [update]);

  const move = (by: 1 | -1) => {
    const el = row.current;
    const first = el?.firstElementChild;
    if (!el || !(first instanceof HTMLElement)) return;
    const gap = Number.parseFloat(getComputedStyle(el).columnGap) || 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: by * (first.offsetWidth + gap), behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <section aria-roledescription="carousel" aria-label={label} className="grid min-w-0 gap-4">
      <ul
        ref={row}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region takes focus, so keyboard users can scroll it
        tabIndex={0}
        aria-label="Testimonials"
        className="relative flex min-w-0 snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth rounded-xl pb-2 outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:scroll-auto"
      >
        {slides.map((slide, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: the slides are fixed for the page
            key={i}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}`}
            className="grid w-[85%] shrink-0 snap-start @min-[37rem]:w-[calc((100%-1rem)/2)] @min-[61rem]:w-[calc((100%-2rem)/3)]"
          >
            {slide}
          </li>
        ))}
      </ul>
      {slides.length > 1 ? (
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className={BUTTON}
            onClick={() => !at.start && move(-1)}
            aria-disabled={at.start}
            aria-label="Previous testimonial"
          >
            <ChevronLeftIcon aria-hidden className="size-5" />
          </button>
          <button
            type="button"
            className={BUTTON}
            onClick={() => !at.end && move(1)}
            aria-disabled={at.end}
            aria-label="Next testimonial"
          >
            <ChevronRightIcon aria-hidden className="size-5" />
          </button>
        </div>
      ) : null}
    </section>
  );
}
