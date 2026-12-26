import { describe, expect, it } from "vitest";
import { type Mark, markEdit, plainWords } from "./post-text.ts";

/** Presses a button on text whose selection is between the bars, and shows the same after. */
function press(marked: string, mark: Mark): string {
  const start = marked.indexOf("|");
  const end = marked.lastIndexOf("|") - (marked.lastIndexOf("|") > start ? 1 : 0);
  const text = marked.replaceAll("|", "");
  const e = markEdit(text, start, end, mark);
  const next = text.slice(0, e.from) + e.insert + text.slice(e.to);
  const [a, b] = e.select;
  return `${next.slice(0, a)}|${next.slice(a, b)}|${next.slice(b)}`;
}

describe("markEdit", () => {
  it("puts bold and italic around the words, and takes them off again", () => {
    expect(press("a |dark| mode", "bold")).toBe("a **|dark|** mode");
    expect(press("a **|dark|** mode", "bold")).toBe("a |dark| mode");
    expect(press("a |dark| mode", "italic")).toBe("a _|dark|_ mode");
    expect(press("a _|dark|_ mode", "italic")).toBe("a |dark| mode");
    expect(press("|", "bold")).toBe("**||**");
  });

  it("puts headings and lists at the start of each line, and takes them off again", () => {
    expect(press("one\ntw|o\nthree", "heading")).toBe("one\n## two||\nthree");
    expect(press("## tw|o", "heading")).toBe("two||");
    expect(press("on|e\ntw|o\nthree", "list")).toBe("|- one\n- two|\nthree");
    expect(press("|- one\n- two|", "list")).toBe("|one\ntwo|");
    expect(press("|", "list")).toBe("- ||");
  });

  it("leaves the cursor where a link still needs typing", () => {
    expect(press("see |this|", "link")).toBe("see [this](|https://|)");
    expect(press("see |", "link")).toBe("see [||](https://)");
    expect(press("|A cat|", "image")).toBe("![A cat](|https://|)");
  });
});

describe("plainWords", () => {
  it("drops headings and marks, and keeps the words", () => {
    expect(
      plainWords(
        "## What changed\n\nUse **dark mode** and _more_, see [the guide](https://x.co).\n\n- One\n- `Two`\n\n![A cat](https://x.co/a.png) <b>End</b>",
      ),
    ).toBe("Use dark mode and more, see the guide. One Two End");
  });

  it("leaves names with underscores and sums alone", () => {
    expect(plainWords("Set snake_case_name, 2 * 3 * 4")).toBe("Set snake_case_name, 2 * 3 * 4");
  });
});
