// The small drawings on the Design panel's choices: 20 by 14, in the text's colour.

const draw = (body: React.ReactNode) => (
  <svg viewBox="0 0 20 14" aria-hidden="true" className="h-3.5 w-5" fill="none">
    {body}
  </svg>
);
const stroke = { stroke: "currentColor", strokeWidth: 1.5 } as const;
const bars = (...at: [number, number][]) =>
  draw(
    at.map(([x, width], i) => (
      <rect key={x + width} x={x} y={1.5 + i * 4.5} width={width} height="2" fill="currentColor" />
    )),
  );
const letter = (size: number) => <span style={{ fontSize: size, lineHeight: 1 }}>A</span>;
const corner = (r: number) =>
  draw(<path d={`M4 13V${2 + r}a${r} ${r} 0 0 1 ${r}-${r}H17`} {...stroke} />);
const logo = (x: number) =>
  draw(
    <>
      <rect x=".75" y=".75" width="18.5" height="12.5" rx="1" {...stroke} strokeWidth={1} />
      <rect x={x} y="3" width="5" height="3.5" fill="currentColor" />
    </>,
  );

export const drawings = {
  small: letter(11),
  medium: letter(14),
  large: letter(18),
  line: draw(<path d="M1 11.5H19M2.5 3v5" {...stroke} />),
  box: draw(
    <>
      <rect x="1" y="1.5" width="18" height="11" rx="1.5" {...stroke} />
      <path d="M4.5 4.5v5" {...stroke} />
    </>,
  ),
  filled: draw(<rect x="1" y="2.5" width="18" height="9" rx="2" fill="currentColor" />),
  outline: draw(<rect x="1.75" y="3.25" width="16.5" height="7.5" rx="1.5" {...stroke} />),
  left: bars([1, 14], [1, 18], [1, 9]),
  centre: bars([3, 14], [1, 18], [5.5, 9]),
  sharp: corner(0),
  soft: corner(4),
  round: corner(9),
  logoLeft: logo(3),
  logoCentre: logo(7.5),
  logoRight: logo(12),
};
