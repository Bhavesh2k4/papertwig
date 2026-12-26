"use client";

// Paper confetti over an ending (builder refresh; redone 2026-12-25): two bursts from the
// bottom corners that slow down, turn over and flutter to the ground. Hand-written on one canvas,
// no library. In the form's button colour and our four. Hidden from assistive technology, and not
// drawn at all for visitors who ask for less motion.

import { useEffect, useRef } from "react";

const COLOURS = ["--tool", "--blue-500", "--yellow-300", "--pink-300", "--orange-400"];
const PIECES = 170;
const SECONDS = 4.5;
const GRAVITY = 1500;
/** The speed left after a second in the air; paper stops flying quickly. */
const DRAG = 0.09;
/** Nothing falls faster than this, in pixels a second. */
const FLOAT = 210;

type Piece = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  shape: "sheet" | "dot" | "ribbon";
  colour: string;
  turn: number;
  spin: number;
  flip: number;
  flips: number;
  sway: number;
  wait: number;
};

const between = (a: number, b: number) => a + Math.random() * (b - a);

function burst(width: number, height: number, colours: string[]): Piece[] {
  const power = Math.sqrt(height) * 62;
  return Array.from({ length: PIECES }, (_, i) => {
    const left = i % 2 === 0;
    // Up and inwards, most of them steep, so the middle fills too.
    const angle = between(0.24, 0.47) * Math.PI;
    const speed = power * between(0.45, 1.1);
    return {
      x: left ? -10 : width + 10,
      y: height * between(0.86, 1),
      vx: Math.cos(angle) * speed * (left ? 1 : -1) * Math.min(1.3, Math.max(0.45, width / 1000)),
      vy: -Math.sin(angle) * speed,
      size: between(6, 11),
      shape: i % 9 === 0 ? "ribbon" : i % 5 === 0 ? "dot" : "sheet",
      colour: colours[i % colours.length] ?? "currentColor",
      turn: between(0, Math.PI * 2),
      spin: between(-5, 5),
      flip: between(0, Math.PI * 2),
      flips: between(5, 12),
      sway: between(14, 46),
      wait: i > PIECES * 0.6 ? between(0.18, 0.4) : 0,
    };
  });
}

function draw(c: CanvasRenderingContext2D, p: Piece) {
  c.save();
  c.translate(p.x, p.y);
  c.rotate(p.turn);
  c.fillStyle = p.colour;
  c.strokeStyle = p.colour;
  if (p.shape === "ribbon") {
    c.lineWidth = p.size * 0.34;
    c.lineCap = "round";
    c.beginPath();
    for (let i = 0; i <= 12; i++)
      c.lineTo((i - 6) * p.size * 0.3, Math.sin(i * 1.1 + p.flip) * p.size * 0.42);
    c.stroke();
  } else {
    // Seen from the side it is thin, as a sheet that turns over is.
    c.scale(1, Math.cos(p.flip));
    c.beginPath();
    if (p.shape === "dot") c.arc(0, 0, p.size * 0.48, 0, Math.PI * 2);
    else c.roundRect(-p.size / 2, -p.size * 0.75, p.size, p.size * 1.5, 1.5);
    c.fill();
  }
  c.restore();
}

export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { width, height } = canvas.getBoundingClientRect();
    const sharp = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * sharp;
    canvas.height = height * sharp;
    c.scale(sharp, sharp);
    const style = getComputedStyle(canvas);
    const colours = COLOURS.map((name) => style.getPropertyValue(name).trim()).filter(Boolean);
    const pieces = burst(width, height, colours);
    let frame = 0;
    let last = performance.now();
    let time = 0;
    const step = (now: number) => {
      // A tab left and come back to goes on from where it was.
      const dt = Math.min(0.034, (now - last) / 1000);
      last = now;
      time += dt;
      c.clearRect(0, 0, width, height);
      c.globalAlpha = Math.min(1, Math.max(0, (SECONDS - time) / 0.8));
      const slow = DRAG ** dt;
      for (const p of pieces) {
        if (time < p.wait) continue;
        p.vx *= slow;
        p.vy = Math.min(FLOAT, p.vy * slow + GRAVITY * dt * (p.vy < 0 ? 0.62 : 0.3));
        p.flip += p.flips * dt;
        p.turn += p.spin * dt;
        p.x += (p.vx + Math.sin(p.flip * 0.5) * p.sway) * dt;
        p.y += p.vy * dt;
        if (p.y < height + 20) draw(c, p);
      }
      if (time < SECONDS) frame = requestAnimationFrame(step);
      else c.clearRect(0, 0, width, height);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-50 size-full" />
  );
}
