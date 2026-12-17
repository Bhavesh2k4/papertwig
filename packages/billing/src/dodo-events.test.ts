import { describe, expect, it } from "vitest";
import { DODO_WEBHOOK_EVENTS, endpointProblem } from "./dodo-events.ts";

describe("endpointProblem (Dodo)", () => {
  it("is missing without an endpoint", () => {
    expect(endpointProblem(null)).toEqual({ kind: "missing" });
  });

  it("is disabled when Dodo stopped sending", () => {
    expect(endpointProblem({ disabled: true, eventTypes: null })).toEqual({ kind: "disabled" });
  });

  it("is fine with no filter (every event) or every needed event", () => {
    expect(endpointProblem({ disabled: false, eventTypes: null })).toBeNull();
    expect(endpointProblem({ disabled: false, eventTypes: [] })).toBeNull();
    expect(
      endpointProblem({ disabled: false, eventTypes: [...DODO_WEBHOOK_EVENTS, "invoice.paid"] }),
    ).toBeNull();
  });

  it("names the needed events a filter leaves out", () => {
    const sent = DODO_WEBHOOK_EVENTS.filter((t) => !t.startsWith("payment."));
    expect(endpointProblem({ disabled: false, eventTypes: sent })).toEqual({
      kind: "events",
      missing: ["payment.succeeded", "payment.failed", "payment.cancelled"],
      needed: DODO_WEBHOOK_EVENTS,
    });
  });
});
