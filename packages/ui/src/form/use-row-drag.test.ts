import { describe, expect, it } from "vitest";
import { landsAt, placeOf } from "./use-row-drag";

const rows = [0, 58, 116, 174].map((top) => ({ top, height: 50 }));

describe("dragging a row", () => {
  it("lands in the place nearest to it, and never outside the list", () => {
    expect(landsAt(rows, 0, 20)).toBe(0);
    expect(landsAt(rows, 0, 40)).toBe(1);
    expect(landsAt(rows, 3, -120)).toBe(1);
    expect(landsAt(rows, 1, 5000)).toBe(3);
    expect(landsAt(rows, 1, -5000)).toBe(0);
  });

  it("gives every row one place, the same as taking it out and putting it in", () => {
    for (let from = 0; from < 4; from++)
      for (let to = 0; to < 4; to++) {
        const order = [0, 1, 2, 3];
        order.splice(to, 0, ...order.splice(from, 1));
        expect([0, 1, 2, 3].map((i) => placeOf(i, from, to))).toEqual(
          [0, 1, 2, 3].map((i) => order.indexOf(i)),
        );
      }
  });
});
