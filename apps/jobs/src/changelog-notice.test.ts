import { PermanentError } from "@papertwig/core";
import { NOTICE_BATCH, readUnsubscribe } from "@papertwig/core/changelog-notice";
import type { PlanKey } from "@papertwig/core/plans";
import { importVoterKey } from "@papertwig/core/vote";
import type { NoticeBatch } from "@papertwig/db/changelog-notice";
import type { OutboxJob, Tx } from "@papertwig/db/outbox";
import type { BatchMessage } from "@papertwig/email";
import { describe, expect, it, vi } from "vitest";
import { type ChangelogNoticeDeps, changelogNoticeHandlers } from "./changelog-notice.ts";

const tx = { stand: "in" } as unknown as Tx;
const WS = "ws-1";
const POST = "0190a000-0000-7000-8000-0000000000c1";
const SITE = "https://acme.papertwig.link";
const voterKey = () => importVoterKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(4))));
const voterId = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const job = (data: unknown = { postId: POST, site: SITE }, workspaceId: string | null = WS) =>
  ({
    id: "0190a000-0000-7000-8000-000000000001",
    workspaceId,
    topic: "changelog.notify",
    attempts: 1,
    data,
  }) satisfies OutboxJob;

const sending = (n: number): NoticeBatch => ({
  state: "send",
  projectName: "Acme",
  post: { title: "Dark mode is here", slug: "dark-mode" },
  recipients: Array.from({ length: n }, (_, i) => ({
    voterId: voterId(i),
    email: `v${i}@example.test`,
    ideas: ["Dark mode"],
  })),
});

function setup(batch: NoticeBatch, over: Partial<ChangelogNoticeDeps> = {}) {
  const base = {
    from: "Papertwig <hi@mail.papertwig.com>",
    plan: vi.fn(async (): Promise<PlanKey> => "starter"),
    takeEmail: vi.fn(async () => true),
    noticeBatch: vi.fn(async () => batch),
    recordNotices: vi.fn(async () => {}),
    stopNotices: vi.fn(async () => {}),
    queueNotice: vi.fn(async () => "0190a000-0000-7000-8000-0000000000ee"),
    sendBatch: vi.fn(async (_m: BatchMessage[], _k: string) => ({ ok: true as const })),
    voterKey,
    later: vi.fn(),
  };
  // Every override is a vi.fn too.
  const deps = { ...base, ...over } as typeof base;
  const handle = changelogNoticeHandlers(deps)["changelog.notify"];
  return { deps, run: (j = job()) => handle(j, tx) };
}

describe("changelog.notify", () => {
  it("emails each voter once, with their ideas, the post's link and a signed unsubscribe", async () => {
    const t = setup(sending(2));
    await t.run();
    expect(t.deps.noticeBatch).toHaveBeenCalledWith(tx, WS, POST, NOTICE_BATCH);
    const [messages, idempotencyKey] = t.deps.sendBatch.mock.calls[0] ?? [];
    expect(idempotencyKey).toBe("changelog-notify/0190a000-0000-7000-8000-000000000001");
    expect(messages?.map((m) => m.to)).toEqual(["v0@example.test", "v1@example.test"]);
    const first = messages?.[0];
    expect(first?.subject).toBe("Acme: Dark mode shipped");
    expect(first?.text).toContain(`${SITE}/changelog/dark-mode`);
    expect(first?.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    const stop = new URL(first?.headers?.["List-Unsubscribe"]?.slice(1, -1) ?? "");
    expect(stop.origin + stop.pathname).toBe(`${SITE}/feedback/unsubscribe/confirm`);
    expect(first?.text).toContain(`${SITE}/feedback/unsubscribe?v=`);
    expect(
      await readUnsubscribe(
        await voterKey(),
        stop.searchParams.get("v"),
        stop.searchParams.get("t"),
      ),
    ).toBe(voterId(0));
    expect(t.deps.takeEmail).toHaveBeenCalledTimes(2);
    expect(t.deps.recordNotices).toHaveBeenCalledWith(tx, WS, POST, [voterId(0), voterId(1)]);
    expect(t.deps.queueNotice).not.toHaveBeenCalled();
  });

  it("sends nothing on Free, for a post gone or unpublished, or with no one to email", async () => {
    const free = setup(sending(2), { plan: vi.fn(async (): Promise<PlanKey> => "free") });
    await free.run();
    expect(free.deps.noticeBatch).not.toHaveBeenCalled();
    for (const batch of [{ state: "gone" } as const, sending(0)]) {
      const t = setup(batch);
      await t.run();
      expect(t.deps.sendBatch).not.toHaveBeenCalled();
      expect(t.deps.takeEmail).not.toHaveBeenCalled();
      expect(t.deps.queueNotice).not.toHaveBeenCalled();
    }
  });

  it("before notify_after, queues itself for then and sends nothing", async () => {
    const t = setup({ state: "wait", seconds: 540 });
    await t.run();
    expect(t.deps.queueNotice).toHaveBeenCalledWith(tx, WS, { postId: POST, site: SITE });
    expect(t.deps.later).toHaveBeenCalledWith({ id: "0190a000-0000-7000-8000-0000000000ee" }, 540);
    expect(t.deps.sendBatch).not.toHaveBeenCalled();
  });

  it("a full batch queues the next at once", async () => {
    const t = setup(sending(NOTICE_BATCH));
    await t.run();
    expect(t.deps.sendBatch.mock.calls[0]?.[0]).toHaveLength(NOTICE_BATCH);
    expect(t.deps.later).toHaveBeenCalledWith({ id: "0190a000-0000-7000-8000-0000000000ee" }, 0);
  });

  it("stops when the month's emails run out: sends those taken, marks the post", async () => {
    const takeEmail = vi.fn(async () => takeEmail.mock.calls.length <= 1);
    const t = setup(sending(NOTICE_BATCH), { takeEmail });
    await t.run();
    expect(t.deps.sendBatch.mock.calls[0]?.[0]).toHaveLength(1);
    expect(t.deps.recordNotices).toHaveBeenCalledWith(tx, WS, POST, [voterId(0)]);
    expect(t.deps.stopNotices).toHaveBeenCalledWith(tx, WS, POST);
    expect(t.deps.queueNotice).not.toHaveBeenCalled();
    const none = setup(sending(3), { takeEmail: vi.fn(async () => false) });
    await none.run();
    expect(none.deps.sendBatch).not.toHaveBeenCalled();
    expect(none.deps.stopNotices).toHaveBeenCalled();
  });

  it("retries a failed send without recording anyone; a refused request fails for good", async () => {
    const retry = setup(sending(2), {
      sendBatch: vi.fn(async () => ({
        ok: false as const,
        permanent: false,
        code: "x",
        status: 503,
      })),
    });
    await expect(retry.run()).rejects.toThrow("email send failed");
    expect(retry.deps.recordNotices).not.toHaveBeenCalled();
    const refused = setup(sending(2), {
      sendBatch: vi.fn(async () => ({
        ok: false as const,
        permanent: true,
        code: "bad",
        status: 422,
      })),
    });
    await expect(refused.run()).rejects.toBeInstanceOf(PermanentError);
    const repeat = setup(sending(2), {
      sendBatch: vi.fn(async () => ({
        ok: false as const,
        permanent: true,
        code: "invalid_idempotent_request",
        status: 409,
      })),
    });
    await repeat.run();
    expect(repeat.deps.recordNotices).toHaveBeenCalled();
  });

  it("refuses a bad payload or a job with no workspace", async () => {
    const t = setup(sending(1));
    await expect(t.run(job({ postId: "x", site: SITE }))).rejects.toBeInstanceOf(PermanentError);
    await expect(t.run(job(undefined, null))).rejects.toBeInstanceOf(PermanentError);
    expect(t.deps.noticeBatch).not.toHaveBeenCalled();
  });
});
