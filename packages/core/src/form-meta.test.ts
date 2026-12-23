import { describe, expect, it } from "vitest";
import { refusedDraftProblems, SaveDraftInput } from "./form-meta.ts";

// The problems a refused draft save lists (the builder's autosave and, since Phase 8b
// slice 4, the MCP draft tools): paths inside the draft, or ["name"].

describe("refusedDraftProblems", () => {
  it("gives paths inside the draft and the name's own path, nothing else", () => {
    const parsed = SaveDraftInput.safeParse({
      id: "not-a-uuid",
      revision: 0,
      name: "",
      draft: {
        layout: "single",
        questions: [{ id: "q1", type: "short_text", label: "", required: false }],
      },
    });
    if (parsed.success) throw new Error("should be refused");
    const problems = refusedDraftProblems(parsed.error);
    expect(problems.map((p) => p.path)).toEqual(
      expect.arrayContaining([["name"], ["questions", 0, "label"]]),
    );
    // The id's problem is not the builder's to show.
    expect(problems.some((p) => p.path[0] === "id")).toBe(false);
    expect(problems.every((p) => p.message.length > 0)).toBe(true);
  });
});
