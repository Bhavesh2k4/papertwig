import { describe, expect, it, vi } from "vitest";
import { pullStream, type StreamSource } from "./db.ts";

// Phase 5 slice 3: the exports' streamed bodies read their source a piece at a time and
// always close it once; a failure errors the download instead of ending it short.

function source(pieces: (string | null | Error)[]) {
  const close = vi.fn(async () => {});
  const opened = vi.fn();
  const open = async (): Promise<StreamSource> => {
    opened();
    return {
      next: async () => {
        const p = pieces.shift();
        if (p instanceof Error) throw p;
        return p ?? null;
      },
      close,
    };
  };
  return { open, close, opened };
}

const text = (stream: ReadableStream<Uint8Array>) => new Response(stream).text();

describe("pullStream", () => {
  it("sends every piece in order, skips empty ones, then closes the source once", async () => {
    const s = source(["a,b\r\n", "", "1,2\r\n", null]);
    expect(await text(pullStream(s.open, () => {}))).toBe("a,b\r\n1,2\r\n");
    expect(s.close).toHaveBeenCalledTimes(1);
  });

  it("opens nothing until it is read", async () => {
    const s = source([null]);
    pullStream(s.open, () => {});
    await Promise.resolve();
    expect(s.opened).not.toHaveBeenCalled();
  });

  it("errors the stream, reports it and closes the source when a piece fails", async () => {
    const boom = new Error("database gone");
    const s = source(["a\r\n", boom]);
    const onError = vi.fn();
    await expect(text(pullStream(s.open, onError))).rejects.toThrow("database gone");
    expect(onError).toHaveBeenCalledWith(boom);
    expect(s.close).toHaveBeenCalledTimes(1);
  });

  it("errors the stream when the source cannot open", async () => {
    const onError = vi.fn();
    const stream = pullStream(() => Promise.reject(new Error("no connection")), onError);
    await expect(text(stream)).rejects.toThrow("no connection");
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("closes the source when the reader goes away", async () => {
    const s = source(["a\r\n", "b\r\n", "c\r\n", null]);
    const reader = pullStream(s.open, () => {}).getReader();
    await reader.read();
    await reader.cancel();
    expect(s.close).toHaveBeenCalledTimes(1);
  });
});
