// A short burst of paper confetti over an ending (builder refresh). Hand-written: 36 spans
// and one keyframe in theme.css, no library. Hidden from assistive technology, and not
// drawn at all for visitors who ask for less motion.

const COLOURS = ["bg-blue-500", "bg-yellow-300", "bg-pink-300", "bg-orange-400", "bg-tool"];
const PIECES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: (i % 9) * 0.07,
  drift: ((i * 53) % 120) - 60,
  spin: ((i * 71) % 720) - 360,
  colour: COLOURS[i % COLOURS.length],
}));

export function Confetti() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden motion-reduce:hidden"
    >
      {PIECES.map((p) => (
        <span
          key={`${p.left}-${p.delay}-${p.drift}`}
          className={`absolute -top-4 h-3 w-2 rounded-[2px] ${p.colour}`}
          style={{
            left: `${p.left}%`,
            animation: `pt-confetti 1.8s ${p.delay}s ease-in forwards`,
            ["--drift" as string]: `${p.drift}px`,
            ["--spin" as string]: `${p.spin}deg`,
          }}
        />
      ))}
    </div>
  );
}
