import { log } from "./log.ts";

// The transport @better-auth/cimd fetches AI apps' client metadata documents (and their
// jwks_uri) with (Phase 8b slice 1). Workers' fetch cannot pin an address, so `isAllowed`
// (core isAllowedClientUrl) limits it to hosts we know; it never follows a redirect, waits
// at most 5 seconds and reads at most 16 KB.

export type MetadataFetch = (
  input: Request | string | URL,
  init?: RequestInit,
) => Promise<Response>;

export const METADATA_MAX_BYTES = 16 * 1024;
const TIMEOUT_MS = 5000;

export function allowlistedFetch(
  isAllowed: (url: string) => boolean,
  send: typeof fetch = fetch,
): MetadataFetch {
  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!isAllowed(url)) {
      log.warn("mcp.client_host_refused", { host: hostOf(url) });
      throw new Error("client metadata host not allowed");
    }
    const response = await send(url, {
      method: "GET",
      headers: init?.headers,
      redirect: "manual",
      // Ours always applies, with any signal the caller passes.
      signal: init?.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(TIMEOUT_MS)])
        : AbortSignal.timeout(TIMEOUT_MS),
    });
    // Handed back unfollowed: the plugin refuses anything but a 200.
    if (response.status >= 300 && response.status < 400) {
      log.warn("mcp.client_redirect_refused", { host: hostOf(url), status: response.status });
      await response.body?.cancel();
      return new Response(null, { status: response.status });
    }
    if (!response.ok)
      log.warn("mcp.client_fetch_status", { host: hostOf(url), status: response.status });
    const body = await readCapped(response);
    return new Response(body, { status: response.status, headers: response.headers });
  };
}

async function readCapped(response: Response): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > METADATA_MAX_BYTES) {
    await response.body?.cancel();
    throw new Error("client metadata too large");
  }
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > METADATA_MAX_BYTES) {
      await reader.cancel();
      throw new Error("client metadata too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "(invalid)";
  }
}
