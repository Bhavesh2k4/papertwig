import { describe, expect, it } from "vitest";
import { emptyHistory, type History, moveOn, remember, step } from "./history";

describe("history", () => {
  it("goes back and forward one step at a time, with quick edits as one step", () => {
    let h: History<string> = emptyHistory;
    h = remember(h, "", 0); // "a"
    h = remember(h, "a", 100); // "ab", still typing
    h = remember(h, "ab", 5000); // "ab!"
    const one = step(h, "ab!", "undo");
    expect(one?.doc).toBe("ab");
    const two = one && step(one.history, one.doc, "undo");
    expect(two?.doc).toBe("");
    expect(two && step(two.history, two.doc, "undo")).toBeNull();
    const again = two && step(two.history, two.doc, "redo");
    expect(again?.doc).toBe("ab");
    expect(again && step(again.history, again.doc, "redo")?.doc).toBe("ab!");
  });

  it("drops what was undone at the next edit, which is its own step however quick", () => {
    const undone = step(remember(emptyHistory as History<string>, "a", 1000), "b", "undo");
    if (!undone) throw new Error("nothing undone");
    const h = remember(undone.history, "a", 1001);
    expect(h.future).toEqual([]);
    expect(step(h, "c", "undo")?.doc).toBe("a");
  });

  it("starts again on another page, keeping only an edit that opened it", () => {
    let h: History<string> = emptyHistory;
    h = remember(h, "page 1", 0);
    h = remember(h, "page 1 edited", 5000);
    expect(moveOn(h, false)).toEqual(emptyHistory);
    const added = moveOn(h, true);
    expect(added.past).toEqual(["page 1 edited"]);
    // The next edit is its own step, however quick.
    expect(remember(added, "page 2", 5001).past).toEqual(["page 1 edited", "page 2"]);
  });

  it("keeps the last hundred steps", () => {
    let h: History<number> = emptyHistory;
    for (let i = 0; i < 150; i++) h = remember(h, i, i * 1000);
    expect(h.past).toHaveLength(100);
    expect(h.past[0]).toBe(50);
  });
});
