import { describe, expect, it } from "vitest";
import { EMAIL_ROWS, LIMIT_ROWS } from "./fair-use.ts";

const table = (rows: typeof LIMIT_ROWS) => rows.map((r) => [r.label, ...r.values]);

describe("the fair use page's tables", () => {
  it("shows the limits the plan cards leave out", () => {
    expect(table(LIMIT_ROWS)).toEqual([
      ["Page and widget views a month", "50,000", "250,000", "1,000,000"],
      ["Responses taken past the month’s", "5,000, locked", "25,000, locked", "50,000 a month"],
      ["Files in one response", "25 MB", "100 MB", "100 MB"],
      ["AI (MCP) calls a minute", "None", "30", "60"],
      ["AI (MCP) calls a day", "None", "1,000", "5,000"],
    ]);
  });

  it("says who gets which email: on Free, confirmations and the daily summary", () => {
    expect(table(EMAIL_ROWS)).toEqual([
      ["The person: confirming a signup, vote or comment", "Yes", "Yes", "Yes"],
      ["You: daily summary", "Yes", "Yes", "Yes"],
      ["You: an email on every response", "No", "Yes", "Yes"],
      ["The person: a thank-you", "No", "Yes", "Yes"],
      ["Voters: their idea shipped", "No", "Yes", "Yes"],
      ["Voters: weekly update", "No", "Yes", "Yes"],
    ]);
  });
});
