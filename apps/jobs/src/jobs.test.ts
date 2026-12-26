import { DOMAIN_FOLLOW_DELAY_S, DOMAIN_FOLLOW_ROUNDS, PermanentError } from "@papertwig/core";
import type { OutboxJob, Tx } from "@papertwig/db/outbox";
import type { ResponseDigest } from "@papertwig/db/response-digest";
import type { SendResult } from "@papertwig/email";
import type { FileStore } from "@papertwig/platform/files";
import type { SnapshotStore } from "@papertwig/platform/snapshots";
import { afterEach, describe, expect, it, vi } from "vitest";
import { consume, type QueueMessage } from "./consume.ts";
import { createHandlers, WEBHOOKS_SEND } from "./handlers.ts";

const job = (data: unknown): OutboxJob => ({
  id: "0190a000-0000-7000-8000-000000000001",
  workspaceId: null,
  topic: "auth.magic_link",
  attempts: 1,
  data,
});
// Handlers that do not read the database ignore the transaction; snapshot tests pass a
// stand-in that their fake readLive checks it receives.
const tx = { stand: "in" } as unknown as Tx;
const noKv: SnapshotStore = {
  get: async () => null,
  put: async () => {},
  delete: async () => {},
  list: async () => ({ keys: [], list_complete: true }),
};

/** KV list over a test's Map: one page, every key with the prefix. */
const listOf = (data: Map<string, string>) => async (o: { prefix: string }) => ({
  keys: [...data.keys()].filter((k) => k.startsWith(o.prefix)).map((name) => ({ name })),
  list_complete: true,
});
const noFiles: FileStore = {
  put: async () => undefined,
  get: async () => null,
  delete: async () => {},
  list: async () => ({ objects: [], truncated: false }),
};
const deps = {
  kv: noKv,
  readLive: async () => null,
  takeBoard: async () => null,
  takeWall: async () => null,
  files: noFiles,
  claimDigest: async () => null,
  owners: async () => [],
  plan: async () => "starter" as const,
  alert: async () => {},
  recalculatePositions: async () => 0,
  fanOutWebhooks: async () => 0,
  fanOutFeedbackWebhooks: async () => 0,
  checkDomain: async () => null,
  followDomain: async () => "0190a000-0000-7000-8000-0000000000ff",
  removeDomains: async () => true,
  later: () => {},
  appUrl: "https://app.example",
  readResponse: async () => null,
  replyAddress: async () => null,
  acceptedBetween: async () => 0,
  addressAnsweredBetween: async () => false,
  noticeBatch: async () => ({ state: "gone" as const }),
  recordNotices: async () => {},
  queueNotice: async () => "0190a000-0000-7000-8000-0000000000fe",
  sendBatch: async () => ({ ok: true as const }),
  voterKey: () =>
    crypto.subtle.importKey("raw", new Uint8Array(32), { name: "HMAC", hash: "SHA-256" }, false, [
      "sign",
    ]),
  digestBatch: async () => ({ state: "gone" as const }),
  advanceDigest: async () => {},
  queueDigest: async () => "0190a000-0000-7000-8000-0000000000fd",
  pagesSite: () => ({ protocol: "https:" as const, hostSuffix: ".papertwig.test" }),
  takeInvite: async () => null,
  inviteSent: async () => {},
};

const link = { email: "person@example.test", url: "https://app.example/verify?token=t0k3n" };

describe("auth.magic_link handler", () => {
  afterEach(() => vi.restoreAllMocks());

  function handlerWith(result: SendResult) {
    const send = vi.fn(async () => result);
    const handlers = createHandlers({ send, from: "Papertwig <from@example.test>", ...deps });
    const handle = (j: OutboxJob) => handlers["auth.magic_link"](j, tx);
    return { send, handle };
  }

  it("sends the link to the address, keyed by the job id", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await handle(job(link));
    expect(send).toHaveBeenCalledOnce();
    const [message, key] = send.mock.calls[0] as unknown as [Record<string, string>, string];
    expect(message.to).toBe(link.email);
    expect(message.from).toBe("Papertwig <from@example.test>");
    expect(message.text).toContain(link.url);
    expect(message.subject).toBe("Sign in to Papertwig");
    expect(message.html).toContain('src="cid:logo"');
    expect(message.text).toContain("Expires in 10 minutes");
    expect(key).toBe("magic-link/0190a000-0000-7000-8000-000000000001");
  });

  it("refuses a malformed payload without sending", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await expect(handle(job({ email: "nope" }))).rejects.toBeInstanceOf(PermanentError);
    expect(send).not.toHaveBeenCalled();
  });

  it("stops on a permanent failure and retries a temporary one", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const permanent = handlerWith({
      ok: false,
      permanent: true,
      code: "validation_error",
      status: 422,
    });
    await expect(permanent.handle(job(link))).rejects.toBeInstanceOf(PermanentError);
    const temporary = handlerWith({ ok: false, permanent: false, code: "rate_limit", status: 429 });
    const err = await temporary.handle(job(link)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(PermanentError);
    // The log carries codes only, never the address or the link.
    const logged = warn.mock.calls.flat().join("\n");
    expect(logged).toContain("validation_error");
    expect(logged).not.toContain(link.email);
    expect(logged).not.toContain("t0k3n");
  });
});

describe("board.verify_email handler", () => {
  afterEach(() => vi.restoreAllMocks());
  const vote = {
    email: "ada@example.test",
    url: "https://acme.pages.example/feedback/verify?token=v0teT0ken",
    projectName: "Acme",
  };
  const theirs = (data: unknown, workspaceId: string | null = "ws_a"): OutboxJob => ({
    ...job(data),
    topic: "board.verify_email",
    workspaceId,
  });

  function handlerWith(result: SendResult) {
    const send = vi.fn(async () => result);
    const from = "Papertwig <f@x.test>";
    const handlers = createHandlers({ ...deps, send, from });
    const handle = (j: OutboxJob) => handlers["board.verify_email"](j, tx);
    return { send, handle };
  }

  it("sends the link keyed by the job", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await handle(theirs(vote));
    const [message, key] = send.mock.calls[0] as unknown as [Record<string, string>, string];
    expect(message.to).toBe(vote.email);
    expect(message.subject).toBe("Confirm your vote on Acme");
    expect(message.text).toContain(vote.url);
    expect(key).toBe("board-verify/0190a000-0000-7000-8000-000000000001");
  });

  it("refuses a bad payload or no workspace", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await expect(handle(theirs({ ...vote, url: "nope" }))).rejects.toBeInstanceOf(PermanentError);
    await expect(handle(theirs(vote, null))).rejects.toBeInstanceOf(PermanentError);
    expect(send).not.toHaveBeenCalled();
  });

  it("stops on a refusal, retries the rest; logs no address or link", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const refused = handlerWith({
      ok: false,
      permanent: true,
      code: "validation_error",
      status: 422,
    });
    await expect(refused.handle(theirs(vote))).rejects.toBeInstanceOf(PermanentError);
    const later = handlerWith({ ok: false, permanent: false, code: "rate_limit", status: 429 });
    const err = await later.handle(theirs(vote)).catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(PermanentError);
    const logged = warn.mock.calls.flat().join("\n");
    expect(logged).not.toContain(vote.email);
    expect(logged).not.toContain("v0teT0ken");
  });
});

describe("form.email_code handler", () => {
  const code = {
    email: "ada@example.test",
    code: "012345",
    formName: "Apply",
    until: "2999-01-01T00:00:00.000Z",
  };
  const theirs = (data: unknown, workspaceId: string | null = "ws_a"): OutboxJob => ({
    ...job(data),
    topic: "form.email_code",
    workspaceId,
  });
  const handlerWith = (result: SendResult) => {
    const send = vi.fn(async () => result);
    const handlers = createHandlers({ ...deps, send, from: "Papertwig <f@x.test>" });
    return { send, handle: (j: OutboxJob) => handlers["form.email_code"](j, tx) };
  };

  it("sends the code keyed by the job", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await handle(theirs(code));
    const [message, key] = send.mock.calls[0] as unknown as [Record<string, string>, string];
    expect(message.to).toBe(code.email);
    expect(message.subject).toBe("012345 is your code for Apply");
    expect(key).toBe("email-code/0190a000-0000-7000-8000-000000000001");
  });

  it("sends nothing once the code stopped working, or for a malformed job", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await handle(theirs({ ...code, until: "2020-01-01T00:00:00.000Z" }));
    await expect(handle(theirs({ ...code, code: "12" }))).rejects.toBeInstanceOf(PermanentError);
    await expect(handle(theirs(code, null))).rejects.toBeInstanceOf(PermanentError);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("waitlist.verify_email handler", () => {
  afterEach(() => vi.restoreAllMocks());
  const signup = {
    email: "ada@example.test",
    url: "https://launch.pages.example/verify?token=s3cr3tT0ken",
    formName: "Launch list",
  };
  const theirs = (data: unknown, workspaceId: string | null = "ws_a"): OutboxJob => ({
    ...job(data),
    topic: "waitlist.verify_email",
    workspaceId,
  });

  function handlerWith(result: SendResult) {
    const send = vi.fn(async () => result);
    const from = "Papertwig <f@x.test>";
    const handlers = createHandlers({ ...deps, send, from });
    const handle = (j: OutboxJob) => handlers["waitlist.verify_email"](j, tx);
    return { send, handle };
  }

  it("sends the link keyed by the job", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await handle(theirs(signup));
    const [message, key] = send.mock.calls[0] as unknown as [Record<string, string>, string];
    expect(message.to).toBe(signup.email);
    expect(message.subject).toBe("Confirm your email for Launch list");
    expect(message.text).toContain(signup.url);
    expect(key).toBe("waitlist-verify/0190a000-0000-7000-8000-000000000001");
  });

  it("refuses a malformed payload or a job with no workspace, sending nothing", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await expect(handle(theirs({ ...signup, url: "nope" }))).rejects.toBeInstanceOf(PermanentError);
    await expect(handle(theirs(signup, null))).rejects.toBeInstanceOf(PermanentError);
    expect(send).not.toHaveBeenCalled();
  });

  it("counts a used key as sent, stops on a refusal, retries the rest; logs no address or link", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const used = handlerWith({
      ok: false,
      permanent: true,
      code: "invalid_idempotent_request",
      status: 409,
    });
    await expect(used.handle(theirs(signup))).resolves.toBeUndefined();
    const refused = handlerWith({
      ok: false,
      permanent: true,
      code: "validation_error",
      status: 422,
    });
    await expect(refused.handle(theirs(signup))).rejects.toBeInstanceOf(PermanentError);
    const later = handlerWith({ ok: false, permanent: false, code: "rate_limit", status: 429 });
    const err = await later.handle(theirs(signup)).catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(PermanentError);
    const logged = warn.mock.calls.flat().join("\n");
    expect(logged).not.toContain(signup.email);
    expect(logged).not.toContain("s3cr3tT0ken");
  });
});

describe("waitlist.positions handler", () => {
  afterEach(() => vi.restoreAllMocks());
  const formId = "0190a000-0000-7000-8000-0000000000f1";
  const theirs = (data: unknown, workspaceId: string | null = "ws_a"): OutboxJob => ({
    ...job(data),
    topic: "waitlist.positions",
    workspaceId,
  });

  function handlerWith(written = 3) {
    const recalculatePositions = vi.fn(async () => written);
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", recalculatePositions });
    const handle = (j: OutboxJob) => handlers["waitlist.positions"](j, tx);
    return { recalculatePositions, handle };
  }

  it("recalculates the waitlist on the row's workspace, in the job's transaction", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { recalculatePositions, handle } = handlerWith();
    await handle(theirs({ formId }));
    expect(recalculatePositions).toHaveBeenCalledExactlyOnceWith(tx, "ws_a", formId);
  });

  it("refuses a bad payload or a row with no workspace, without recalculating", async () => {
    const { recalculatePositions, handle } = handlerWith();
    await expect(handle(theirs({ formId: "nope" }))).rejects.toBeInstanceOf(PermanentError);
    await expect(handle(theirs({ formId }, null))).rejects.toBeInstanceOf(PermanentError);
    expect(recalculatePositions).not.toHaveBeenCalled();
  });

  it("lets a database error through, so the queue retries", async () => {
    const recalculatePositions = vi.fn(async () => {
      throw new Error("deadlock detected");
    });
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", recalculatePositions });
    const err = await handlers["waitlist.positions"](theirs({ formId }), tx).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(PermanentError);
  });
});

describe("workspace.response_digest handler", () => {
  afterEach(() => vi.restoreAllMocks());
  const digestJob: OutboxJob = {
    ...job({ day: "2026-12-10" }),
    topic: "workspace.response_digest",
    workspaceId: "ws-1",
  };
  const owners = [
    { userId: "u1", email: "one@example.test" },
    { userId: "u2", email: "two@example.test" },
  ];
  const forms = [
    { formId: "f1", name: "Contact us", count: 9 },
    { formId: "f2", name: "Apply", count: 5 },
  ];
  const digest = (recipients = owners): ResponseDigest => ({ total: 14, forms, recipients });
  const ok: SendResult = { ok: true };
  const fail = (permanent: boolean, code = "x"): SendResult => ({
    ok: false,
    permanent,
    code,
    status: permanent ? 422 : 503,
  });

  // The job's transaction: its savepoint records whether it was rolled back (threw).
  function setup(found: ResponseDigest | null, ...results: SendResult[]) {
    const savepoint = { stand: "savepoint" } as unknown as Tx;
    const rolledBack: boolean[] = [];
    const jobTx = {
      transaction: async (fn: (sp: Tx) => Promise<void>) => {
        try {
          await fn(savepoint);
          rolledBack.push(false);
        } catch (err) {
          rolledBack.push(true);
          throw err;
        }
      },
    } as unknown as Tx;
    const claimDigest = vi.fn(async () => found);
    const send = vi.fn(async () => results.shift() ?? ok);
    const handlers = createHandlers({
      ...deps,
      send,
      from: "Papertwig <from@example.test>",
      claimDigest,
      appUrl: "https://app.example",
    });
    const handle = (j: OutboxJob = digestJob) => handlers["workspace.response_digest"](j, jobTx);
    return { handle, send, claimDigest, rolledBack, savepoint };
  }

  it("takes the workspace's responses in a savepoint and emails each owner once, keyed by job and owner", async () => {
    const t = setup(digest());
    await t.handle();
    expect(t.claimDigest).toHaveBeenCalledExactlyOnceWith(t.savepoint, "ws-1");
    expect(t.rolledBack).toEqual([false]);
    const calls = t.send.mock.calls as unknown as [Record<string, string>, string][];
    expect(calls.map(([m, k]) => [m.to, k])).toEqual([
      ["one@example.test", `response-digest/${digestJob.id}/u1`],
      ["two@example.test", `response-digest/${digestJob.id}/u2`],
    ]);
    const message = calls[0]?.[0];
    expect(message?.subject).toBe("Your daily summary: 14 new responses");
    expect(message?.text).toContain(
      "Contact us: 9\nhttps://app.example/dashboard/forms/f1/responses",
    );
    expect(message?.text).toContain("Apply: 5\nhttps://app.example/dashboard/forms/f2/responses");
  });

  it("sends nothing when nothing is waiting or there is no owner to tell", async () => {
    const none = setup(null);
    await none.handle();
    expect(none.send).not.toHaveBeenCalled();
    const nobody = setup(digest([]));
    await nobody.handle();
    expect(nobody.send).not.toHaveBeenCalled();
  });

  it("retries a temporary failure with the responses put back", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = setup(digest(), ok, fail(false));
    const err = await t.handle().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(PermanentError);
    expect(t.rolledBack).toEqual([true]);
    // Codes only in the log, never an address.
    const logged = warn.mock.calls.flat().join("\n");
    expect(logged).not.toContain("example.test");
  });

  it("counts a key already used for this owner as sent", async () => {
    const t = setup(digest(owners.slice(0, 1)), fail(true, "invalid_idempotent_request"));
    await t.handle();
    expect(t.rolledBack).toEqual([false]);
  });

  it("skips an owner whose address is refused when another got it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = setup(digest(), fail(true), ok);
    await t.handle();
    expect(t.send).toHaveBeenCalledTimes(2);
    expect(t.rolledBack).toEqual([false]);
  });

  it("fails permanently with the responses put back when nobody could get it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = setup(digest(), fail(true), fail(true));
    await expect(t.handle()).rejects.toBeInstanceOf(PermanentError);
    expect(t.rolledBack).toEqual([true]);
  });

  it("refuses a malformed payload and a job with no workspace, without taking anything", async () => {
    const t = setup(digest());
    await expect(t.handle({ ...digestJob, data: { day: "yesterday" } })).rejects.toBeInstanceOf(
      PermanentError,
    );
    await expect(t.handle({ ...digestJob, workspaceId: null })).rejects.toBeInstanceOf(
      PermanentError,
    );
    expect(t.claimDigest).not.toHaveBeenCalled();
  });
});

describe("snapshot handlers", () => {
  const formId = "0190a000-0000-7000-8000-0000000000f1";
  const versionId = "0190a000-0000-7000-8000-0000000000a1";
  const ws = "ws-1";

  function setup(live: { versionId: string; schema: unknown } | null) {
    const data = new Map<string, string>();
    const kv: SnapshotStore = {
      get: async (k) => data.get(k) ?? null,
      put: async (k, v) => {
        data.set(k, v);
      },
      delete: async (k) => {
        data.delete(k);
      },
      list: listOf(data),
    };
    const reads: unknown[][] = [];
    const handlers = createHandlers({
      send: vi.fn(),
      from: "x",
      kv,
      readLive: async (...args) => {
        reads.push(args);
        return live;
      },
      takeBoard: deps.takeBoard,
      takeWall: deps.takeWall,
      files: noFiles,
      claimDigest: deps.claimDigest,
      owners: deps.owners,
      plan: deps.plan,
      alert: deps.alert,
      recalculatePositions: deps.recalculatePositions,
      fanOutWebhooks: deps.fanOutWebhooks,
      fanOutFeedbackWebhooks: deps.fanOutFeedbackWebhooks,
      checkDomain: deps.checkDomain,
      followDomain: deps.followDomain,
      removeDomains: deps.removeDomains,
      later: deps.later,
      appUrl: deps.appUrl,
      readResponse: deps.readResponse,
      replyAddress: deps.replyAddress,
      acceptedBetween: deps.acceptedBetween,
      addressAnsweredBetween: deps.addressAnsweredBetween,
      noticeBatch: deps.noticeBatch,
      recordNotices: deps.recordNotices,
      queueNotice: deps.queueNotice,
      sendBatch: deps.sendBatch,
      voterKey: deps.voterKey,
      digestBatch: deps.digestBatch,
      advanceDigest: deps.advanceDigest,
      queueDigest: deps.queueDigest,
      pagesSite: deps.pagesSite,
      takeInvite: deps.takeInvite,
      inviteSent: deps.inviteSent,
    });
    const at = (topic: OutboxJob["topic"], payload: unknown, workspaceId: string | null = ws) =>
      handlers[topic]({ ...job(payload), topic, workspaceId }, tx);
    return { data, reads, at };
  }

  it("form.snapshot copies the live version, keyed by version, inside the job's transaction", async () => {
    const def = { layout: "single", questions: [] };
    const { data, reads, at } = setup({ versionId, schema: def });
    await at("form.snapshot", { formId });
    await at("form.snapshot", { formId }); // repeated: same result
    expect(reads).toEqual([
      [tx, ws, formId],
      [tx, ws, formId],
    ]);
    expect([...data]).toEqual([[`form-version/${versionId}`, JSON.stringify(def)]]);
  });

  it("form.snapshot writes nothing for a form that is gone", async () => {
    const { data, at } = setup(null);
    await at("form.snapshot", { formId });
    expect(data.size).toBe(0);
  });

  it("snapshot.delete removes every listed version, and a repeat is harmless", async () => {
    const { data, at } = setup(null);
    data.set(`form-version/${versionId}`, "{}");
    data.set("form-version/other", "{}");
    await at("snapshot.delete", { versionIds: [versionId] });
    await at("snapshot.delete", { versionIds: [versionId] });
    expect([...data.keys()]).toEqual(["form-version/other"]);
  });

  function boardSetup(
    built: {
      projectSlug: string;
      snapshot: unknown;
      comments: { ideaId: string; copy: unknown }[];
      changelog?: unknown;
    } | null,
  ) {
    const data = new Map<string, string>();
    const kv: SnapshotStore = {
      get: async (k) => (data.has(k) ? JSON.parse(data.get(k) ?? "null") : null),
      put: async (k, v) => {
        data.set(k, v);
      },
      delete: async (k) => {
        data.delete(k);
      },
      list: listOf(data),
    };
    const takes: unknown[][] = [];
    const handlers = createHandlers({
      ...deps,
      send: vi.fn(),
      from: "x",
      kv,
      takeBoard: async (...args) => {
        takes.push(args);
        return built && { changelog: undefined, ...built };
      },
    });
    const at = (topic: OutboxJob["topic"], payload: unknown, workspaceId: string | null = ws) =>
      handlers[topic]({ ...job(payload), topic, workspaceId }, tx);
    return { data, takes, at };
  }
  const boardId = "0190a000-0000-7000-8000-00000000b0a1";

  it("board.snapshot writes the board under its project's slug, inside the job's transaction", async () => {
    const snapshot = { v: 1, state: "open", ideas: [] };
    const copy = { v: 1, ideaId: "i1", comments: [] };
    const { data, takes, at } = boardSetup({
      projectSlug: "acme",
      snapshot,
      comments: [
        { ideaId: "i1", copy },
        { ideaId: "i2", copy: null },
      ],
    });
    data.set("comments/acme/i2", "{}");
    await at("board.snapshot", { boardId });
    await at("board.snapshot", { boardId }); // repeated: same result
    expect(takes).toEqual([
      [tx, boardId],
      [tx, boardId],
    ]);
    // Each due idea's comments are written, or deleted when it shows none (slice 4).
    expect([...data].sort()).toEqual([
      ["board/acme", JSON.stringify(snapshot)],
      ["comments/acme/i1", JSON.stringify(copy)],
    ]);
  });

  it("board.snapshot writes the changelog only when it changed (slice 6)", async () => {
    const changelog = { v: 1, posts: [], builtAt: "2026-12-22T00:00:00.000Z" };
    const due = boardSetup({ projectSlug: "acme", snapshot: {}, comments: [], changelog });
    await due.at("board.snapshot", { boardId });
    expect(due.data.get("changelog/acme")).toBe(JSON.stringify(changelog));
    const unchanged = boardSetup({ projectSlug: "acme", snapshot: {}, comments: [] });
    unchanged.data.set("changelog/acme", "kept");
    await unchanged.at("board.snapshot", { boardId });
    expect(unchanged.data.get("changelog/acme")).toBe("kept");
  });

  it("board.snapshot writes nothing for a board that is gone; board.delete removes copies", async () => {
    const { data, at } = boardSetup(null);
    await at("board.snapshot", { boardId });
    expect(data.size).toBe(0);
    data.set("board/acme", "{}");
    data.set("board/other", "{}");
    data.set("comments/acme/i1", "{}");
    data.set("comments/other/i2", "{}");
    data.set("changelog/acme", "{}");
    await at("board.delete", { projectSlugs: ["acme", "never-written"] });
    await at("board.delete", { projectSlugs: ["acme"] });
    expect([...data.keys()]).toEqual(["board/other", "comments/other/i2"]);
  });

  it("refuses malformed board payloads and a board job with no workspace", async () => {
    const { at } = boardSetup(null);
    await expect(at("board.snapshot", { boardId: "nope" })).rejects.toBeInstanceOf(PermanentError);
    await expect(at("board.snapshot", { boardId }, null)).rejects.toBeInstanceOf(PermanentError);
    await expect(at("board.delete", { projectSlugs: [] })).rejects.toBeInstanceOf(PermanentError);
  });

  it("wall.snapshot writes the wall under its project and wall slug; nothing when it is gone", async () => {
    const wallId = "0190a000-0000-7000-8000-00000000ba11";
    const snapshot = { v: 1, state: "open", cards: [] };
    const { data, at } = boardSetup(null);
    await at("wall.snapshot", { wallId });
    expect(data.size).toBe(0);
    const takes: unknown[][] = [];
    const handlers = createHandlers({
      ...deps,
      send: vi.fn(),
      from: "x",
      kv: {
        get: async () => null,
        put: async (k, v) => {
          data.set(k, v);
        },
        delete: async (k) => {
          data.delete(k);
        },
        list: listOf(data),
      },
      takeWall: async (...args) => {
        takes.push(args);
        return { projectSlug: "acme", wallSlug: "home", snapshot };
      },
    });
    const job_ = { ...job({ wallId }), topic: "wall.snapshot" as const, workspaceId: ws };
    await handlers["wall.snapshot"](job_, tx);
    await handlers["wall.snapshot"](job_, tx); // repeated: same result
    expect(takes).toEqual([
      [tx, wallId],
      [tx, wallId],
    ]);
    expect([...data]).toEqual([["wall/acme/home", JSON.stringify(snapshot)]]);
    await expect(at("wall.snapshot", { wallId: "nope" })).rejects.toBeInstanceOf(PermanentError);
    await expect(at("wall.snapshot", { wallId }, null)).rejects.toBeInstanceOf(PermanentError);
  });

  it("wall.delete removes single walls and every wall of a project, and is safe to repeat", async () => {
    const { data, at } = boardSetup(null);
    for (const k of ["wall/acme/home", "wall/acme/old", "wall/acme/x", "wall/other/home"]) {
      data.set(k, "{}");
    }
    data.set("board/acme", "{}");
    const moved = { walls: [{ projectSlug: "acme", wallSlug: "old" }] };
    await at("wall.delete", moved);
    await at("wall.delete", moved);
    expect([...data.keys()].sort()).toEqual([
      "board/acme",
      "wall/acme/home",
      "wall/acme/x",
      "wall/other/home",
    ]);
    await at("wall.delete", { projectSlugs: ["acme", "never-written"] });
    expect([...data.keys()].sort()).toEqual(["board/acme", "wall/other/home"]);
    await expect(at("wall.delete", {})).rejects.toBeInstanceOf(PermanentError);
  });

  it("refuses malformed payloads and a snapshot job with no workspace", async () => {
    const { at } = setup(null);
    await expect(at("form.snapshot", { formId: "nope" })).rejects.toBeInstanceOf(PermanentError);
    await expect(at("form.snapshot", { formId }, null)).rejects.toBeInstanceOf(PermanentError);
    await expect(at("snapshot.delete", { versionIds: ["x"] })).rejects.toBeInstanceOf(
      PermanentError,
    );
  });
});

describe("files.delete handler", () => {
  const ws = "ws-1";
  const f1 = "0190a000-0000-7000-8000-0000000000f1";
  const f2 = "0190a000-0000-7000-8000-0000000000f2";

  function setup() {
    const keys = new Set([
      `w/${ws}/f/${f1}/a`,
      `w/${ws}/f/${f1}/b`,
      `w/${ws}/f/${f2}/c`,
      `w/other/f/${f1}/d`,
      `w/${ws}/t/${f1}/e`,
      `w/other/t/${f1}/g`,
    ]);
    const files: FileStore = {
      ...noFiles,
      list: async ({ prefix }) => ({
        objects: [...keys].filter((k) => k.startsWith(prefix)).map((key) => ({ key })),
        truncated: false,
      }),
      delete: async (k) => {
        for (const x of typeof k === "string" ? [k] : k) keys.delete(x);
      },
    };
    const handlers = createHandlers({ send: vi.fn(), from: "x", ...deps, files });
    const at = (payload: unknown, workspaceId: string | null = ws) =>
      handlers["files.delete"]({ ...job(payload), topic: "files.delete", workspaceId }, tx);
    return { keys, at };
  }

  it("deletes the listed forms' files under the job's own workspace, and a repeat is harmless", async () => {
    const { keys, at } = setup();
    await at({ formIds: [f1] });
    await at({ formIds: [f1] });
    expect([...keys].sort()).toEqual([
      `w/other/f/${f1}/d`,
      `w/other/t/${f1}/g`,
      `w/${ws}/f/${f2}/c`,
      `w/${ws}/t/${f1}/e`,
    ]);
  });

  it("deletes the listed projects' avatars under the job's own workspace (Phase 8)", async () => {
    const { keys, at } = setup();
    await at({ projectIds: [f1] });
    expect(keys.has(`w/${ws}/t/${f1}/e`)).toBe(false);
    expect(keys.has(`w/other/t/${f1}/g`)).toBe(true);
    expect(keys.size).toBe(5);
  });

  it("deletes single avatars by their exact keys under the job's own workspace (slice 3)", async () => {
    const { keys, at } = setup();
    const t1 = "0190a000-0000-7000-8000-0000000000a1";
    const t2 = "0190a000-0000-7000-8000-0000000000a2";
    keys.add(`w/${ws}/t/${f1}/${t1}`);
    keys.add(`w/${ws}/t/${f1}/${t2}`);
    keys.add(`w/other/t/${f1}/${t1}`);
    const avatars = [{ projectId: f1, testimonialId: t1 }];
    await at({ avatars });
    await at({ avatars });
    expect(keys.has(`w/${ws}/t/${f1}/${t1}`)).toBe(false);
    expect(keys.has(`w/${ws}/t/${f1}/${t2}`)).toBe(true);
    expect(keys.has(`w/other/t/${f1}/${t1}`)).toBe(true);
    expect(keys.has(`w/${ws}/t/${f1}/e`)).toBe(true);
    await expect(
      at({ avatars: [{ projectId: f1, testimonialId: "../e" }] }),
    ).rejects.toBeInstanceOf(PermanentError);
  });

  it("refuses a malformed payload and a job with no workspace", async () => {
    const { keys, at } = setup();
    await expect(at({ formIds: ["../x"] })).rejects.toBeInstanceOf(PermanentError);
    await expect(at({ formIds: [] })).rejects.toBeInstanceOf(PermanentError);
    await expect(at({ projectIds: ["../x"] })).rejects.toBeInstanceOf(PermanentError);
    await expect(at({ formIds: [f1] }, null)).rejects.toBeInstanceOf(PermanentError);
    expect(keys.size).toBe(6);
  });
});

describe("consume", () => {
  afterEach(() => vi.restoreAllMocks());

  function message(body: unknown) {
    const state = { acked: false, retried: false };
    const msg: QueueMessage = {
      id: "m",
      attempts: 1,
      body,
      ack: () => {
        state.acked = true;
      },
      retry: () => {
        state.retried = true;
      },
    };
    return { msg, state };
  }

  it("acks processed messages and retries failed ones, independently", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const ok = message("ok");
    const bad = message("bad");
    const ok2 = message("ok");
    await consume([ok.msg, bad.msg, ok2.msg], async (body) => {
      if (body === "bad") throw new Error("boom");
      return "done";
    });
    expect(ok.state).toEqual({ acked: true, retried: false });
    expect(bad.state).toEqual({ acked: false, retried: true });
    expect(ok2.state).toEqual({ acked: true, retried: false });
  });
});

describe("webhook.fanout handler", () => {
  afterEach(() => vi.restoreAllMocks());
  const ws = "w-row";
  const fanJob = (data: unknown, workspaceId: string | null = ws): OutboxJob => ({
    id: "0190a000-0000-7000-8000-000000000009",
    workspaceId,
    topic: "webhook.fanout",
    attempts: 1,
    data,
  });
  const payload = {
    submissionId: "0190a000-0000-7000-8000-0000000000aa",
    createdAt: "2026-12-14T10:00:00.000Z",
  };

  it("adds the response's deliveries for the outbox row's workspace, then starts a send", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const fanOutWebhooks = vi.fn(async () => 1);
    const later = vi.fn();
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", fanOutWebhooks, later });
    await handlers["webhook.fanout"](fanJob(payload), tx);
    expect(fanOutWebhooks).toHaveBeenCalledWith(tx, ws, {
      submissionId: payload.submissionId,
      createdAt: new Date(payload.createdAt),
    });
    expect(later).toHaveBeenCalledExactlyOnceWith(WEBHOOKS_SEND, 0);
  });

  it("starts no send when no delivery was added", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const later = vi.fn();
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", later });
    await handlers["webhook.fanout"](fanJob(payload), tx);
    expect(later).not.toHaveBeenCalled();
  });

  it("fails for good on a bad payload or a row without a workspace", async () => {
    const fanOutWebhooks = vi.fn(async () => 1);
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", fanOutWebhooks });
    const handle = handlers["webhook.fanout"];
    await expect(handle(fanJob({ submissionId: "x" }), tx)).rejects.toBeInstanceOf(PermanentError);
    await expect(handle(fanJob(payload, null), tx)).rejects.toBeInstanceOf(PermanentError);
    expect(fanOutWebhooks).not.toHaveBeenCalled();
  });
});

describe("webhook.feedback handler (slice 10)", () => {
  afterEach(() => vi.restoreAllMocks());
  const ws = "w-row";
  const feedbackJob = (data: unknown, workspaceId: string | null = ws): OutboxJob => ({
    id: "0190a000-0000-7000-8000-000000000010",
    workspaceId,
    topic: "webhook.feedback",
    attempts: 1,
    data,
  });
  const change = {
    event: "feedback.idea.status_changed",
    subjectId: "0190a000-0000-7000-8000-0000000000bb",
    subjectAt: "2026-12-22T10:00:00.000Z",
    detail: { from: "pending", to: "open" },
  };
  const created = {
    event: "feedback.idea.created",
    subjectId: "0190a000-0000-7000-8000-0000000000cc",
    subjectAt: "2026-12-22T09:00:00.000Z",
  };

  it("adds the events' deliveries for the outbox row's workspace, then starts a send", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const fanOutFeedbackWebhooks = vi.fn(async () => 2);
    const later = vi.fn();
    const handlers = createHandlers({
      ...deps,
      send: vi.fn(),
      from: "x",
      fanOutFeedbackWebhooks,
      later,
    });
    await handlers["webhook.feedback"](feedbackJob({ events: [change, created] }), tx);
    expect(fanOutFeedbackWebhooks).toHaveBeenCalledWith(tx, ws, [
      { ...change, subjectAt: new Date(change.subjectAt) },
      { ...created, subjectAt: new Date(created.subjectAt) },
    ]);
    expect(later).toHaveBeenCalledExactlyOnceWith(WEBHOOKS_SEND, 0);
  });

  it("starts no send when no delivery was added", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const later = vi.fn();
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", later });
    await handlers["webhook.feedback"](feedbackJob({ events: [created] }), tx);
    expect(later).not.toHaveBeenCalled();
  });

  it("fails for good on a bad payload or a row without a workspace", async () => {
    const fanOutFeedbackWebhooks = vi.fn(async () => 1);
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", fanOutFeedbackWebhooks });
    const handle = handlers["webhook.feedback"];
    for (const bad of [
      { events: [] },
      { events: [{ ...created, event: "form.response.created" }] },
      { events: [{ ...change, detail: { from: "x", to: "y" } }] },
    ]) {
      await expect(handle(feedbackJob(bad), tx)).rejects.toBeInstanceOf(PermanentError);
    }
    await expect(handle(feedbackJob({ events: [created] }, null), tx)).rejects.toBeInstanceOf(
      PermanentError,
    );
    expect(fanOutFeedbackWebhooks).not.toHaveBeenCalled();
  });
});

describe("custom domain handlers", () => {
  afterEach(() => vi.restoreAllMocks());
  const ws = "w-domain";
  const domainJob = (
    topic: "domain.check" | "domain.remove",
    data: unknown,
    workspaceId: string | null = ws,
  ) => ({
    ...job(data),
    topic,
    workspaceId,
  });
  const domainId = "0190a000-0000-7000-8000-0000000000dd";

  it("checks the domain for the outbox row's workspace", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const checkDomain = vi.fn(async () => "waiting_txt");
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", checkDomain });
    await handlers["domain.check"](domainJob("domain.check", { domainId }), tx);
    expect(checkDomain).toHaveBeenCalledWith(tx, ws, domainId);
    await expect(
      handlers["domain.check"](domainJob("domain.check", { domainId }, null), tx),
    ).rejects.toBeInstanceOf(PermanentError);
  });

  it("looks again in 5 minutes while the domain is not live, for an hour", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    for (const outcome of ["waiting_txt", "dns_failed", "connecting"]) {
      const followDomain = vi.fn(async () => "0190a000-0000-7000-8000-0000000000f1");
      const later = vi.fn();
      const handlers = createHandlers({
        ...deps,
        send: vi.fn(),
        from: "x",
        checkDomain: async () => outcome,
        followDomain,
        later,
      });
      await handlers["domain.check"](domainJob("domain.check", { domainId, round: 3 }), tx);
      expect(followDomain).toHaveBeenCalledExactlyOnceWith(tx, ws, { domainId, round: 4 });
      expect(later).toHaveBeenCalledExactlyOnceWith(
        { id: "0190a000-0000-7000-8000-0000000000f1" },
        DOMAIN_FOLLOW_DELAY_S,
      );
    }
  });

  it("stops looking once live, gone, taken or off, or after the last round", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const cases: [string | null, number][] = [
      ["active", 0],
      ["gone", 0],
      ["taken", 0],
      ["paused", 0],
      ["expired", 0],
      [null, 0],
      ["waiting_txt", DOMAIN_FOLLOW_ROUNDS],
    ];
    for (const [outcome, round] of cases) {
      const followDomain = vi.fn(async () => "x");
      const later = vi.fn();
      const handlers = createHandlers({
        ...deps,
        send: vi.fn(),
        from: "x",
        checkDomain: async () => outcome,
        followDomain,
        later,
      });
      await handlers["domain.check"](domainJob("domain.check", { domainId, round }), tx);
      expect(followDomain, String(outcome)).not.toHaveBeenCalled();
      expect(later).not.toHaveBeenCalled();
    }
  });

  it("removes the domains, and retries while domains are off", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const removeDomains = vi.fn(async () => true);
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", removeDomains });
    const domains = [{ hostname: "forms.example.com", providerId: "ch_1" }];
    await handlers["domain.remove"](domainJob("domain.remove", { domains }), tx);
    expect(removeDomains).toHaveBeenCalledWith(domains);
    const off = createHandlers({
      ...deps,
      send: vi.fn(),
      from: "x",
      removeDomains: async () => false,
    });
    await expect(off["domain.remove"](domainJob("domain.remove", { domains }), tx)).rejects.toThrow(
      "domains off",
    );
    await expect(
      handlers["domain.remove"](domainJob("domain.remove", { domains: [] }), tx),
    ).rejects.toBeInstanceOf(PermanentError);
  });
});

describe("usage.views_notice handler (slice 4b)", () => {
  const notice = (data: unknown, workspaceId: string | null = "ws_1"): OutboxJob => ({
    ...job(data),
    topic: "usage.views_notice",
    workspaceId,
  });
  const owners = async () => [
    { userId: "u1", email: "owner@example.test" },
    { userId: "u2", email: "other@example.test" },
  ];

  it("emails each owner once, keyed by job and owner", async () => {
    const send = vi.fn(
      async (_m: { to: string }, _k: string): Promise<SendResult> => ({
        ok: true,
      }),
    );
    const handlers = createHandlers({ ...deps, send, from: "P <f@x.test>", owners });
    await handlers["usage.views_notice"](
      notice({ period: "2026-12", level: 80, used: 205_000, limit: 250_000 }),
      tx,
    );
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        to: "owner@example.test",
        subject: "You’ve used 80% of this month’s page views",
        text: expect.stringContaining(
          "about 205,000 of the 250,000 views Starter includes this month",
        ),
      }),
      `views-notice/${job({}).id}/u1`,
    );
    expect(send.mock.calls[0]?.[0]).toMatchObject({
      text: expect.stringContaining("https://app.example/dashboard/settings/plan"),
    });
  });

  it("at 100% says pages keep working", async () => {
    const send = vi.fn(
      async (_m: { to: string }, _k: string): Promise<SendResult> => ({
        ok: true,
      }),
    );
    const handlers = createHandlers({ ...deps, send, from: "P <f@x.test>", owners });
    await handlers["usage.views_notice"](
      notice({ period: "2026-12", level: 100, used: 251_000, limit: 250_000 }),
      tx,
    );
    expect(send.mock.calls[0]?.[0]).toMatchObject({
      subject: "You’ve reached this month’s page views",
      text: expect.stringContaining("Nothing is blocked: your forms and pages keep working."),
    });
  });

  it("refuses a bad payload or a row without a workspace; retries a temporary failure", async () => {
    const send = vi.fn(
      async (): Promise<SendResult> => ({
        ok: false,
        code: "rate_limited",
        status: 429,
        permanent: false,
      }),
    );
    const handlers = createHandlers({ ...deps, send, from: "P <f@x.test>", owners });
    const good = { period: "2026-12", level: 80, used: 1, limit: 2 };
    await expect(
      handlers["usage.views_notice"](notice({ ...good, level: 50 }), tx),
    ).rejects.toBeInstanceOf(PermanentError);
    await expect(handlers["usage.views_notice"](notice(good, null), tx)).rejects.toBeInstanceOf(
      PermanentError,
    );
    await expect(handlers["usage.views_notice"](notice(good), tx)).rejects.toThrow(
      "email send failed",
    );
  });
});

describe("usage.responses_notice handler (Phase 9 slice 5)", () => {
  const notice = (data: unknown, workspaceId: string | null = "ws_1"): OutboxJob => ({
    ...job(data),
    topic: "usage.responses_notice",
    workspaceId,
  });
  const owners = async () => [{ userId: "u1", email: "owner@example.test" }];
  const counts = { used: 6_000, limit: 1_000, extra: 5_000 };
  /** The one email sent for a level on a plan. */
  async function sent(level: unknown, planKey: "free" | "pro") {
    const send = vi.fn(
      async (
        _m: { to: string; subject: string; text: string },
        _k: string,
      ): Promise<SendResult> => ({
        ok: true,
      }),
    );
    const plan = async () => planKey;
    const handlers = createHandlers({ ...deps, send, from: "x", owners, plan });
    await handlers["usage.responses_notice"](notice({ ...counts, level }), tx);
    expect(send).toHaveBeenCalledOnce();
    const [message, id] = send.mock.calls[0] ?? [];
    expect(id).toBe(`responses-notice/${job({}).id}/u1`);
    return message;
  }

  it("says what happens past the limit, before it and at it", async () => {
    expect(await sent(80, "free")).toMatchObject({
      to: "owner@example.test",
      subject: "You’ve used 80% of this month’s responses",
      text: expect.stringContaining("they are locked until you upgrade to Starter."),
    });
    const full = await sent(100, "free");
    expect(full?.subject).toBe("You’ve reached this month’s responses");
    expect(full?.text).toContain("Your forms stay open and we keep every new response");
    expect(full?.text).toContain("https://app.example/dashboard/settings/plan");
  });

  it("on Pro says the extra ones show, and whom to ask for more", async () => {
    for (const level of [80, 100]) {
      const text = (await sent(level, "pro"))?.text;
      expect(text).toContain("you see every new response as usual");
      expect(text).toContain("Emails on every response stop until next month");
      expect(text).toContain("Write to support@papertwig.com for custom pricing.");
      expect(text).not.toMatch(/upgrade|locked/i);
    }
  });

  it("says the forms closed, and what opens them: an upgrade, or on Pro next month", async () => {
    const free = await sent("stopped", "free");
    expect(free?.subject).toBe("Your forms stopped accepting responses");
    expect(free?.text).toContain("You have 5,000 locked responses, the most Free keeps.");
    expect(free?.text).toContain("Upgrade to Starter to unlock them and open your forms again.");
    const pro = await sent("stopped", "pro");
    expect(pro?.text).toContain("closed to new ones until next month");
    expect(pro?.text).toContain("Write to support@papertwig.com for custom pricing.");
    expect(pro?.text).not.toMatch(/upgrade|locked/i);
  });

  it("refuses a bad payload or a row without a workspace; retries a temporary failure", async () => {
    const send = vi.fn(
      async (): Promise<SendResult> => ({
        ok: false,
        code: "rate_limited",
        status: 429,
        permanent: false,
      }),
    );
    const plan = async () => "free" as const;
    const handlers = createHandlers({ ...deps, send, from: "x", owners, plan });
    const run = (j: OutboxJob) => handlers["usage.responses_notice"](j, tx);
    await expect(run(notice({ ...counts, level: 50 }))).rejects.toBeInstanceOf(PermanentError);
    await expect(run(notice({ ...counts, level: 80 }, null))).rejects.toBeInstanceOf(
      PermanentError,
    );
    expect(send).not.toHaveBeenCalled();
    await expect(run(notice({ ...counts, level: 80 }))).rejects.toThrow("email send failed");
  });
});

describe("testimonial.posts_gone handler (Phase 10)", () => {
  const gone = (data: unknown, workspaceId: string | null = "ws_1"): OutboxJob => ({
    ...job(data),
    topic: "testimonial.posts_gone",
    workspaceId,
  });
  const owners = async () => [{ userId: "u1", email: "owner@example.test" }];
  const payload = { project: "Acme <b>", slug: "acme", count: 1 };

  it("tells the owners once, with a link to the approved ones", async () => {
    const send = vi.fn(
      async (_m: { text: string; html: string; subject: string }, _k: string) =>
        ({ ok: true }) as SendResult,
    );
    const handlers = createHandlers({ ...deps, send, from: "x", owners });
    await handlers["testimonial.posts_gone"](gone(payload), tx);
    await handlers["testimonial.posts_gone"](gone({ ...payload, count: 3 }), tx);
    const [one, id] = send.mock.calls[0] ?? [];
    expect(id).toBe(`posts-gone/${job({}).id}/u1`);
    expect(one).toMatchObject({
      to: "owner@example.test",
      subject: "A testimonial came off your walls",
      text: expect.stringContaining(
        "https://app.example/dashboard/projects/acme/testimonials?show=approved",
      ),
    });
    expect(one?.html).toContain("Acme &lt;b&gt;");
    expect(send.mock.calls[1]?.[0].subject).toBe("3 testimonials came off your walls");
  });

  it("refuses a bad payload or a row without a workspace", async () => {
    const send = vi.fn();
    const run = (j: OutboxJob) =>
      createHandlers({ ...deps, send, from: "x", owners })["testimonial.posts_gone"](j, tx);
    await expect(run(gone({ ...payload, count: 0 }))).rejects.toBeInstanceOf(PermanentError);
    await expect(run(gone(payload, null))).rejects.toBeInstanceOf(PermanentError);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("testimonial.payments_refused handler (Phase 10)", () => {
  const refused = (data: unknown): OutboxJob => ({
    ...job(data),
    topic: "testimonial.payments_refused",
    workspaceId: "ws_1",
  });
  const owners = async () => [{ userId: "u1", email: "owner@example.test" }];

  it("tells the owners once, with a link to where a new key goes", async () => {
    const send = vi.fn(
      async (_m: { text: string; html: string; subject: string }, _k: string) =>
        ({ ok: true }) as SendResult,
    );
    const run = (data: unknown) =>
      createHandlers({ ...deps, send, from: "x", owners })["testimonial.payments_refused"](
        refused(data),
        tx,
      );
    await run({ project: "Acme <b>", slug: "acme", provider: "stripe" });
    const [one, id] = send.mock.calls[0] ?? [];
    expect(id).toBe(`payments-refused/${job({}).id}/u1`);
    expect(one).toMatchObject({
      to: "owner@example.test",
      subject: "Stripe stopped accepting your key",
      text: expect.stringContaining(
        "https://app.example/dashboard/projects/acme/testimonials/collect",
      ),
    });
    expect(one?.html).toContain("Acme &lt;b&gt;");
    await expect(run({ project: "Acme", slug: "acme", provider: "bank" })).rejects.toBeInstanceOf(
      PermanentError,
    );
  });
});

describe("usage.views_alert handler", () => {
  const past = { period: "2026-12", used: 160_000, limit: 50_000 };
  const alertJob = (data: unknown, workspaceId: string | null = "ws_1"): OutboxJob => ({
    ...job(data),
    topic: "usage.views_alert",
    workspaceId,
  });

  it("tells us, not the owner, with the workspace's id and numbers only, keyed by the job", async () => {
    const send = vi.fn(async (): Promise<SendResult> => ({ ok: true }));
    const alert = vi.fn(async (_a: { subject: string; lines: string[] }, _k: string) => {});
    const plan = async () => "free" as const;
    const handlers = createHandlers({ ...deps, send, from: "P <f@x.test>", alert, plan });
    await handlers["usage.views_alert"](alertJob(past), tx);
    expect(send).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledOnce();
    const [sent, key] = alert.mock.calls[0] ?? [];
    expect(sent?.subject).toBe("An account is at 3 times its views");
    expect(sent?.lines[0]).toBe(
      "Workspace ws_1 and its owner's others had 160,000 views in 2026-12. Their plan, Free, includes 50,000.",
    );
    expect(key).toBe(`views-alert/${job({}).id}`);
  });

  it("refuses a bad payload or a row without a workspace; retries when the email fails", async () => {
    const alert = vi.fn(async () => {
      throw new Error("rate_limited");
    });
    const handlers = createHandlers({ ...deps, send: vi.fn(), from: "x", alert });
    const run = (j: OutboxJob) => handlers["usage.views_alert"](j, tx);
    await expect(run(alertJob({ ...past, limit: 0 }))).rejects.toBeInstanceOf(PermanentError);
    await expect(run(alertJob(past, null))).rejects.toBeInstanceOf(PermanentError);
    expect(alert).not.toHaveBeenCalled();
    const err = await run(alertJob(past)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(PermanentError);
  });
});

describe("workspace.invite handler", () => {
  const invite = {
    email: "sam@example.test",
    url: "https://app.example/invite/t0k3n",
    workspaceName: "Acme",
    inviterName: "Priya",
  };
  const inviteJob = (data: unknown, workspaceId: string | null = "ws-1"): OutboxJob => ({
    ...job(data),
    topic: "workspace.invite",
    workspaceId,
  });

  it("sends the invite once per job", async () => {
    const send = vi.fn(async (): Promise<SendResult> => ({ ok: true }));
    const handlers = createHandlers({ ...deps, send, from: "P <f@example.test>" });
    await handlers["workspace.invite"](inviteJob(invite), tx);
    const [message, key] = send.mock.calls[0] as unknown as [Record<string, string>, string];
    expect(message.to).toBe(invite.email);
    expect(message.subject).toBe("Priya invited you to Acme on Papertwig");
    expect(message.text).toContain(invite.url);
    expect(key).toBe("invite/0190a000-0000-7000-8000-000000000001");
  });

  it("refuses a malformed payload or a row without a workspace", async () => {
    const send = vi.fn(async (): Promise<SendResult> => ({ ok: true }));
    const handlers = createHandlers({ ...deps, send, from: "P <f@example.test>" });
    await expect(
      handlers["workspace.invite"](inviteJob({ email: "x" }), tx),
    ).rejects.toBeInstanceOf(PermanentError);
    await expect(handlers["workspace.invite"](inviteJob(invite, null), tx)).rejects.toBeInstanceOf(
      PermanentError,
    );
    expect(send).not.toHaveBeenCalled();
  });
});
