import { PermanentError } from "@papertwig/core";
import { readUnsubscribe } from "@papertwig/core/changelog-notice";
import { DIGEST_BATCH } from "@papertwig/core/feedback-digest";
import type { PlanKey } from "@papertwig/core/plans";
import { importVoterKey } from "@papertwig/core/vote";
import type { DigestBatch } from "@papertwig/db/feedback-digest";
import type { OutboxJob, Tx } from "@papertwig/db/outbox";
import type { BatchMessage } from "@papertwig/email";
import { describe, expect, it, vi } from "vitest";
import { type FeedbackDigestDeps, feedbackDigestHandlers } from "./feedback-digest.ts";

const tx = { stand: "in" } as unknown as Tx;
const WS = "ws-1";
const BOARD = "0190a000-0000-7000-8000-0000000000b1";
const WEEK = "2026-12-28";
const SITE = "https://acme.papertwig.test";
const IDEA = "0190a000-0000-7000-8000-0000000000a1";
const voterKey = () => importVoterKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));
const voterId = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const job = (data: unknown = { boardId: BOARD, week: WEEK }, workspaceId: string | null = WS) =>
  ({
    id: "0190a000-0000-7000-8000-000000000002",
    workspaceId,
    topic: "board.digest",
    attempts: 1,
    data,
  }) satisfies OutboxJob;

const sending = (n: number): DigestBatch => ({
  state: "send",
  projectName: "Acme",
  projectSlug: "acme",
  posts: [{ title: "Dark mode is here", slug: "dark-mode" }],
  recipients: Array.from({ length: n }, (_, i) => ({
    voterId: voterId(i + 1),
    email: `v${i}@example.test`,
    ideas: i === 0 ? [{ id: IDEA, title: "Export", status: "in_progress" as const }] : [],
  })),
});

function setup(batch: DigestBatch, over: Partial<FeedbackDigestDeps> = {}) {
  const base = {
    from: "Papertwig <hi@mail.papertwig.com>",
    plan: vi.fn(async (): Promise<PlanKey> => "starter"),
    takeEmail: vi.fn(async () => true),
    digestBatch: vi.fn(async () => batch),
    advanceDigest: vi.fn(async () => {}),
    stopDigest: vi.fn(async () => {}),
    queueDigest: vi.fn(async () => "0190a000-0000-7000-8000-0000000000ef"),
    sendBatch: vi.fn(async (_m: BatchMessage[], _k: string) => ({ ok: true as const })),
    voterKey,
    pagesSite: () => ({ protocol: "https:" as const, hostSuffix: ".papertwig.test" }),
    later: vi.fn(),
  };
  // Every override is a vi.fn too.
  const deps = { ...base, ...over } as typeof base;
  const handle = feedbackDigestHandlers(deps)["board.digest"];
  return { deps, run: (j = job()) => handle(j, tx) };
}

describe("board.digest", () => {
  it("emails each person their week, links on the board's host, then moves past them", async () => {
    const { deps, run } = setup(sending(2));
    await run();
    expect(deps.digestBatch).toHaveBeenCalledWith(tx, WS, BOARD, WEEK, DIGEST_BATCH);
    const [messages, key] = deps.sendBatch.mock.calls[0] ?? [[], ""];
    expect(key).toBe("board-digest/0190a000-0000-7000-8000-000000000002");
    expect(messages.map((m) => m.to)).toEqual(["v0@example.test", "v1@example.test"]);
    const [first, second] = messages;
    expect(first?.subject).toBe("Acme: this week's updates");
    expect(first?.text).toContain(`- Dark mode is here: ${SITE}/changelog/dark-mode`);
    expect(first?.text).toContain(`- “Export” is In progress: ${SITE}/feedback/${IDEA}`);
    expect(second?.text).not.toContain("Ideas you follow");
    // The one-click address is signed for that person.
    const header = first?.headers?.["List-Unsubscribe"] ?? "";
    const url = new URL(header.slice(1, -1));
    expect(url.origin + url.pathname).toBe(`${SITE}/feedback/unsubscribe/confirm`);
    expect(
      await readUnsubscribe(await voterKey(), url.searchParams.get("v"), url.searchParams.get("t")),
    ).toBe(voterId(1));
    expect(deps.advanceDigest).toHaveBeenCalledWith(tx, WS, BOARD, voterId(2), 2);
    expect(deps.queueDigest).not.toHaveBeenCalled();
  });

  it("sends nothing on Free, for a board gone or switched off, or a quiet week", async () => {
    for (const batch of [{ state: "gone" }, { state: "empty" }] as DigestBatch[]) {
      const { deps, run } = setup(batch);
      await run();
      expect(deps.sendBatch).not.toHaveBeenCalled();
    }
    const free = setup(sending(1), { plan: vi.fn(async (): Promise<PlanKey> => "free") });
    await free.run();
    expect(free.deps.digestBatch).not.toHaveBeenCalled();
    expect(free.deps.sendBatch).not.toHaveBeenCalled();
  });

  it("a full batch queues the next at once", async () => {
    const { deps, run } = setup(sending(DIGEST_BATCH));
    await run();
    expect(deps.queueDigest).toHaveBeenCalledWith(tx, WS, { boardId: BOARD, week: WEEK });
    expect(deps.later).toHaveBeenCalledWith({ id: "0190a000-0000-7000-8000-0000000000ef" }, 0);
  });

  it("stops when the month's emails run out: sends those taken, marks the board", async () => {
    let left = 1;
    const { deps, run } = setup(sending(3), { takeEmail: vi.fn(async () => left-- > 0) });
    await run();
    expect(deps.sendBatch.mock.calls[0]?.[0]).toHaveLength(1);
    expect(deps.advanceDigest).toHaveBeenCalledWith(tx, WS, BOARD, voterId(1), 1);
    expect(deps.stopDigest).toHaveBeenCalledWith(tx, WS, BOARD);
    expect(deps.queueDigest).not.toHaveBeenCalled();

    const none = setup(sending(2), { takeEmail: vi.fn(async () => false) });
    await none.run();
    expect(none.deps.sendBatch).not.toHaveBeenCalled();
    expect(none.deps.advanceDigest).not.toHaveBeenCalled();
    expect(none.deps.stopDigest).toHaveBeenCalled();
  });

  it("retries a failed send without moving on; a refused request fails for good", async () => {
    const failing = setup(sending(1), {
      sendBatch: vi.fn(async () => ({
        ok: false as const,
        code: "x",
        permanent: false,
        status: 503,
      })),
    });
    await expect(failing.run()).rejects.toThrow("email send failed");
    expect(failing.deps.advanceDigest).not.toHaveBeenCalled();

    const refused = setup(sending(1), {
      sendBatch: vi.fn(async () => ({
        ok: false as const,
        code: "bad",
        permanent: true,
        status: 422,
      })),
    });
    await expect(refused.run()).rejects.toBeInstanceOf(PermanentError);

    const again = setup(sending(1), {
      sendBatch: vi.fn(async () => ({
        ok: false as const,
        code: "invalid_idempotent_request",
        permanent: true,
        status: 409,
      })),
    });
    await again.run();
    expect(again.deps.advanceDigest).toHaveBeenCalled();
  });

  it("refuses a bad payload or a job with no workspace", async () => {
    const { run } = setup(sending(1));
    await expect(run(job({ boardId: "x", week: WEEK }))).rejects.toBeInstanceOf(PermanentError);
    await expect(run(job(undefined, null))).rejects.toBeInstanceOf(PermanentError);
  });
});
