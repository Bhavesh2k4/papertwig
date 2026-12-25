import { describe, expect, it } from "vitest";
import { type ArrowTarget, arrowStep } from "./arrow-keys";

const el = (
  tagName: string,
  attrs: Record<string, string> = {},
  editable = false,
): ArrowTarget => ({
  tagName,
  getAttribute: (name) => attrs[name] ?? null,
  isContentEditable: editable,
});

describe("arrowStep", () => {
  it("goes on with down and right, back with up and left, from the form or a button", () => {
    for (const target of [el("FORM"), el("BUTTON"), el("SPAN", { role: "checkbox" })]) {
      expect(arrowStep("ArrowDown", target)).toBe(1);
      expect(arrowStep("ArrowRight", target)).toBe(1);
      expect(arrowStep("ArrowUp", target)).toBe(-1);
      expect(arrowStep("ArrowLeft", target)).toBe(-1);
    }
    expect(arrowStep("Enter", el("FORM"))).toBe(0);
    expect(arrowStep("PageDown", el("FORM"))).toBe(0);
  });

  it("leaves left and right to a one-line text box's cursor", () => {
    for (const type of [undefined, "text", "email", "tel"]) {
      const box = el("INPUT", type ? { type } : {});
      expect(arrowStep("ArrowDown", box)).toBe(1);
      expect(arrowStep("ArrowUp", box)).toBe(-1);
      expect(arrowStep("ArrowLeft", box)).toBe(0);
      expect(arrowStep("ArrowRight", box)).toBe(0);
    }
  });

  it("goes up and down from a one-line title that is a text area", () => {
    const title = el("TEXTAREA", { "data-one-line": "" });
    expect(
      ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].map((k) => arrowStep(k, title)),
    ).toEqual([1, -1, 0, 0]);
  });

  it("leaves every arrow to controls that use them", () => {
    const own = [
      el("INPUT", { type: "radio" }),
      el("INPUT", { type: "range" }),
      el("INPUT", { type: "number" }),
      el("INPUT", { type: "date" }),
      el("TEXTAREA"),
      el("SELECT"),
      el("BUTTON", { role: "combobox" }),
      el("DIV", { role: "slider" }),
      el("DIV", {}, true),
    ];
    for (const target of own)
      for (const key of ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"])
        expect(arrowStep(key, target)).toBe(0);
  });

  it("lets a checkbox input pass the arrows on", () => {
    expect(arrowStep("ArrowRight", el("INPUT", { type: "checkbox" }))).toBe(1);
  });
});
