import { PLANS, type PlanKey } from "@papertwig/core/plans";
import type { ConnectionWorkspace } from "@papertwig/db/workspace";
import { describe, expect, it, vi } from "vitest";
import {
  charge,
  LIST_TOOL,
  type Meters,
  resolveTarget,
  retryAfter,
  type Target,
  utcDay,
} from "./calls.ts";

const caller = { userId: "user-1", clientId: "https://claude.ai/c", scopes: ["read"] };

function ws(id: string, plan: PlanKey = "starter"): ConnectionWorkspace {
  return {
    id: id as ConnectionWorkspace["id"],
    name: id,
    role: "member",
    plan,
    ownerId: `owner-of-${id}`,
  };
}

function lookups(allowed: ConnectionWorkspace[], ticked: string[]) {
  return {
    workspace: vi.fn(async (id: string) => allowed.find((w) => w.id === id) ?? null),
    tickedIds: vi.fn(async () => ticked),
  };
}

describe("resolveTarget", () => {
  it("never resolves the list tool to a workspace", async () => {
    const l = lookups([ws("a")], ["a"]);
    const call = { id: 1, tool: LIST_TOOL, workspace: "a" };
    expect(await resolveTarget(call, l)).toEqual({ kind: "none", reason: "list" });
    expect(l.workspace).not.toHaveBeenCalled();
  });

  it("checks a named workspace", async () => {
    const l = lookups([ws("a")], ["a", "b"]);
    const target = await resolveTarget({ id: 1, tool: "t", workspace: "a" }, l);
    expect(target).toEqual({ kind: "workspace", workspace: ws("a") });
    const refused = await resolveTarget({ id: 1, tool: "t", workspace: "b" }, l);
    expect(refused).toEqual({ kind: "none", reason: "not_allowed" });
  });

  it("uses the only ticked workspace when none is named, still checked", async () => {
    expect(
      await resolveTarget({ id: 1, tool: "t", workspace: undefined }, lookups([ws("a")], ["a"])),
    ).toEqual({ kind: "workspace", workspace: ws("a") });
    // Ticked, but the person left it or its owner is on Free.
    expect(
      await resolveTarget({ id: 1, tool: "t", workspace: undefined }, lookups([], ["a"])),
    ).toEqual({ kind: "none", reason: "not_allowed" });
  });

  it.each([[[]], [["a", "b"]]])("asks to pick when %j are ticked and none is named", async (t) => {
    const l = lookups([ws("a"), ws("b")], t);
    expect(await resolveTarget({ id: 1, tool: "t", workspace: undefined }, l)).toEqual({
      kind: "none",
      reason: "pick",
    });
    expect(l.workspace).not.toHaveBeenCalled();
  });
});

function meters(minute = true, day = true) {
  return {
    minute: vi.fn<Meters["minute"]>(async () => minute),
    day: vi.fn<Meters["day"]>(async () => day),
  };
}

describe("charge", () => {
  it("counts a workspace call against its owner's plan, a minute then a day", async () => {
    const m = meters();
    expect(await charge(caller, { kind: "workspace", workspace: ws("a", "pro") }, m)).toEqual({
      ok: true,
    });
    expect(m.minute).toHaveBeenCalledWith("pro", "owner:owner-of-a");
    expect(m.day).toHaveBeenCalledWith("owner-of-a", PLANS.pro.limits.mcpCallsPerDay);
  });

  it("counts any other call against the caller's minute at Starter's rate, never a day", async () => {
    const m = meters();
    const target: Target = { kind: "none", reason: "list" };
    expect(await charge(caller, target, m)).toEqual({ ok: true });
    expect(m.minute).toHaveBeenCalledWith("starter", "person:user-1");
    expect(m.day).not.toHaveBeenCalled();
    expect(await charge(caller, target, meters(false))).toEqual({
      ok: false,
      per: "minute",
      limit: PLANS.starter.limits.mcpCallsPerMinute,
      planName: "Starter",
    });
  });

  it("refuses over the minute without touching the day", async () => {
    const m = meters(false);
    const out = await charge(caller, { kind: "workspace", workspace: ws("a") }, m);
    expect(out).toEqual({ ok: false, per: "minute", limit: 30, planName: "Starter" });
    expect(m.day).not.toHaveBeenCalled();
  });

  it("refuses over the day", async () => {
    const out = await charge(
      caller,
      { kind: "workspace", workspace: ws("a") },
      meters(true, false),
    );
    expect(out).toEqual({ ok: false, per: "day", limit: 1_000, planName: "Starter" });
  });

  it("refuses a Free owner outright (connectionWorkspace never returns one)", async () => {
    const m = meters();
    const out = await charge(caller, { kind: "workspace", workspace: ws("a", "free") }, m);
    expect(out).toMatchObject({ ok: false, per: "minute", limit: 0 });
    expect(m.minute).not.toHaveBeenCalled();
    expect(m.day).not.toHaveBeenCalled();
  });
});

describe("retryAfter and utcDay", () => {
  it("waits a minute, or until the next UTC day", () => {
    const at = new Date("2026-12-23T23:59:30.400Z");
    expect(retryAfter("minute", at)).toBe(60);
    expect(retryAfter("day", at)).toBe(30);
    expect(retryAfter("day", new Date("2026-12-31T00:00:00Z"))).toBe(86_400);
    expect(utcDay(at)).toBe("2026-12-23");
  });
});
