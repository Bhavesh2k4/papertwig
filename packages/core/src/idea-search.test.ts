import { describe, expect, it } from "vitest";
import { ideaIndex, searchIdeas, similarIdeas } from "./idea-search.ts";

const ideas = [
  { id: "zap", title: "Zapier integration", details: "Send new ideas to Slack." },
  { id: "dark", title: "Dark mode", details: "Easier on the eyes at night." },
  { id: "csv", title: "Export responses to CSV", details: "" },
  { id: "slack", title: "Slack notifications", details: "" },
  { id: "darkapp", title: "Dark theme for the mobile app", details: "" },
];
const index = ideaIndex(ideas);

describe("searchIdeas", () => {
  it("matches a word's start and small typos, titles first", () => {
    expect(searchIdeas(index, "integ")).toEqual(["zap"]);
    expect(searchIdeas(index, "zappier")).toEqual(["zap"]);
    expect(searchIdeas(index, "csv")).toEqual(["csv"]);
    // In a title beats in details.
    expect(searchIdeas(index, "slack")).toEqual(["slack", "zap"]);
  });

  it("needs every word, and nothing for a blank query", () => {
    expect(searchIdeas(index, "dark mobile")).toEqual(["darkapp"]);
    expect(searchIdeas(index, "   ")).toEqual([]);
    expect(searchIdeas(index, "kubernetes")).toEqual([]);
  });
});

describe("similarIdeas", () => {
  it("finds ideas sharing the title's meaningful words, best first", () => {
    expect(similarIdeas(index, "Add a dark mode please")).toEqual(["dark", "darkapp"]);
    expect(similarIdeas(index, "Integration with Zapier")).toEqual(["zap"]);
  });

  it("ignores common words, short starts and itself; keeps to the limit", () => {
    expect(similarIdeas(index, "Add the")).toEqual([]);
    expect(similarIdeas(index, "da")).toEqual([]);
    expect(similarIdeas(index, "Dark mode", { exclude: "dark" })).toEqual(["darkapp"]);
    expect(similarIdeas(index, "Dark mode", { limit: 1 })).toEqual(["dark"]);
  });

  it("needs half the words to match, so one shared word in a long title is not enough", () => {
    expect(similarIdeas(index, "Weekly email report of mode usage")).toEqual([]);
  });

  it("looks at titles only", () => {
    expect(similarIdeas(index, "night eyes")).toEqual([]);
  });
});
