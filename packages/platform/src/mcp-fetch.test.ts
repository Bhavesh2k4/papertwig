import { afterEach, describe, expect, it, vi } from "vitest";
import { allowlistedFetch, METADATA_MAX_BYTES } from "./mcp-fetch.ts";

const allowed = (url: string) => new URL(url).hostname === "claude.ai";
const DOC = "https://claude.ai/oauth/mcp-oauth-client-metadata";

afterEach(() => {
  vi.restoreAllMocks();
});

function quiet() {
  vi.spyOn(console, "warn").mockImplementation(() => {});
}

describe("allowlistedFetch", () => {
  it("fetches a known host's document without following redirects", async () => {
    const send = vi.fn(async () => Response.json({ client_id: DOC }));
    const res = await allowlistedFetch(allowed, send)(DOC);
    expect(await res.json()).toEqual({ client_id: DOC });
    expect(send).toHaveBeenCalledWith(
      DOC,
      expect.objectContaining({ method: "GET", redirect: "manual" }),
    );
  });

  it("never sends a request to another host", async () => {
    quiet();
    const send = vi.fn(async () => new Response("{}"));
    await expect(allowlistedFetch(allowed, send)("https://evil.example/c")).rejects.toThrow(
      "not allowed",
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("hands a redirect back unfollowed and without its body", async () => {
    quiet();
    const send = vi.fn(
      async () =>
        new Response("moved", { status: 302, headers: { location: "http://169.254.169.254/" } }),
    );
    const res = await allowlistedFetch(allowed, send)(DOC);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("refuses a document over the size cap, declared or streamed", async () => {
    const big = "x".repeat(METADATA_MAX_BYTES + 1);
    const declared = vi.fn(
      async () => new Response("{}", { headers: { "content-length": String(big.length) } }),
    );
    await expect(allowlistedFetch(allowed, declared)(DOC)).rejects.toThrow("too large");
    const streamed = vi.fn(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(big));
              controller.close();
            },
          }),
        ),
    );
    await expect(allowlistedFetch(allowed, streamed)(DOC)).rejects.toThrow("too large");
  });

  it("gives up after its timeout", async () => {
    const send = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    await expect(
      allowlistedFetch(allowed, send)(DOC, { signal: AbortSignal.timeout(10) }),
    ).rejects.toThrow();
  });
});
