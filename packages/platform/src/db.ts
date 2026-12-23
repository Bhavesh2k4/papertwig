import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Client } from "pg";

// The parts of the Hyperdrive binding and the Worker context this file needs, so the
// package typechecks without the Workers runtime types.
export type HyperdriveBinding = { connectionString: string };
export type WaitUntil = (promise: Promise<unknown>) => void;

// One pg client per request, as Cloudflare's Hyperdrive guide shows. Hyperdrive pools in
// transaction mode, so nothing here relies on session settings. The client is closed after
// the response through waitUntil, so closing never delays it.
export async function withDb<T>(
  hyperdrive: HyperdriveBinding,
  waitUntil: WaitUntil,
  fn: (db: NodePgDatabase) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString: hyperdrive.connectionString });
  await client.connect();
  try {
    return await fn(drizzle(client));
  } finally {
    waitUntil(client.end());
  }
}

/**
 * `withDb` that connects only on the first `db()` call (the MCP Worker: a request refused
 * for its token or the off switch never opens one). Closed after `fn` returns, through
 * waitUntil, if it was opened; so `fn` must finish its database work before it returns.
 */
export async function withLazyDb<T>(
  hyperdrive: HyperdriveBinding,
  waitUntil: WaitUntil,
  fn: (db: () => Promise<NodePgDatabase>) => Promise<T>,
): Promise<T> {
  const state: { client: Client | null; opened: Promise<NodePgDatabase> | null } = {
    client: null,
    opened: null,
  };
  const db = () => {
    state.opened ??= (async () => {
      const client = new Client({ connectionString: hyperdrive.connectionString });
      state.client = client;
      await client.connect();
      return drizzle(client);
    })();
    return state.opened;
  };
  try {
    return await fn(db);
  } finally {
    if (state.client) waitUntil(state.client.end().catch(() => {}));
  }
}

/** What a streamed response reads from: the next piece of text, or null at the end. */
export type StreamSource = { next: () => Promise<string | null>; close: () => Promise<void> };

/**
 * A response body made a piece at a time, only as fast as the client reads it (Phase 5
 * slice 3, the CSV exports). The source opens on the first read and closes once: at the
 * end, when the client goes away, or on a failure. A failure errors the stream instead of
 * ending it, so a cut-off download is never taken for a whole one; `onError` logs it.
 */
export function pullStream(
  open: () => Promise<StreamSource>,
  onError: (err: unknown) => void,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let source: StreamSource | null = null;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await source?.close().catch(() => {});
  };
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          source ??= await open();
          // A pull that enqueues nothing is not called again, so skip empty pieces here.
          let text = await source.next();
          while (text === "") text = await source.next();
          if (text === null) {
            await close();
            controller.close();
          } else {
            controller.enqueue(encoder.encode(text));
          }
        } catch (err) {
          onError(err);
          await close();
          controller.error(err);
        }
      },
      cancel: close,
    },
    // Nothing is read ahead: each piece is made when the client asks for it.
    { highWaterMark: 0 },
  );
}

/**
 * `pullStream` on a pg client of its own, open for as long as the stream is read: withDb's
 * client ends when its function returns, which is before a streamed body is sent.
 */
export function streamFromDb(
  hyperdrive: HyperdriveBinding,
  waitUntil: WaitUntil,
  next: (db: NodePgDatabase) => Promise<string | null>,
  onError: (err: unknown) => void,
): ReadableStream<Uint8Array> {
  return pullStream(async () => {
    const client = new Client({ connectionString: hyperdrive.connectionString });
    await client.connect();
    const db = drizzle(client);
    return {
      next: () => next(db),
      close: () => {
        const ended = client.end();
        waitUntil(ended);
        return ended;
      },
    };
  }, onError);
}
