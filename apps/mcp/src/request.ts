// Reads an MCP request's body once, before the SDK, to find whether it is a tool call and
// which workspace it names: that decides whose call limits it counts against, and a call
// over a limit must be refused before any tool runs. The SDK then parses the same text.

/** The largest body accepted (the SDK's own bound is set to the same). */
export const MAX_BODY_BYTES = 64 * 1024;

/** A `tools/call` request: the tool's name and the workspace argument, as sent. */
export type ToolCall = {
  id: string | number | null;
  tool: string;
  /** The `workspace` argument when it is a string; otherwise left to the tool's schema. */
  workspace: string | undefined;
};

/**
 * What the AI app says about itself (exit gate): its name and version, the protocol, and
 * whether it declares elicitation (asking the person itself). From `initialize` (2025-era
 * clients) or each request's `_meta` (2026-07-28). Logged, never acted on.
 */
export type ClientHello = {
  client: string;
  clientVersion: string;
  protocol: string;
  elicitation: boolean;
};

export type ReadBody =
  | { ok: true; text: string; call: ToolCall | null; hello: ClientHello | null }
  | { ok: false; status: 400 | 413; message: string };

export async function readBody(request: Request): Promise<ReadBody> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return tooBig();
  const text = await readCapped(request);
  if (text === null) return tooBig();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: the SDK answers with its parse error. Nothing runs, so nothing is counted.
    return { ok: true, text, call: null, hello: null };
  }
  // JSON-RPC batches left MCP in 2025-06-18; refusing them keeps one call per request, so
  // no call can slip past the limits inside a batch.
  if (Array.isArray(body)) {
    return { ok: false, status: 400, message: "Batches are not supported: send one request." };
  }
  return { ok: true, text, call: toolCall(body), hello: clientHello(body) };
}

const META = "io.modelcontextprotocol/";

function clientHello(body: unknown): ClientHello | null {
  if (!isObject(body) || !isObject(body.params)) return null;
  const params = body.params;
  const meta = isObject(params._meta) ? params._meta : {};
  const initialize = body.method === "initialize";
  const info = initialize ? params.clientInfo : meta[`${META}clientInfo`];
  const capabilities = initialize ? params.capabilities : meta[`${META}clientCapabilities`];
  const protocol = initialize ? params.protocolVersion : meta[`${META}protocolVersion`];
  if (!isObject(info) && !isObject(capabilities)) return null;
  return {
    client: short(isObject(info) ? info.name : undefined),
    clientVersion: short(isObject(info) ? info.version : undefined),
    protocol: short(protocol),
    elicitation: isObject(capabilities) && isObject(capabilities.elicitation),
  };
}

// An app's own words, for a log line: plain, and short.
function short(value: unknown): string {
  return typeof value === "string" ? value.replace(/[^\x20-\x7e]/g, "").slice(0, 64) : "";
}

// Every `tools/call` counts, however malformed its params: the SDK refuses a bad one, but it
// is still a call made.
function toolCall(body: unknown): ToolCall | null {
  if (!isObject(body) || body.method !== "tools/call") return null;
  const id = typeof body.id === "string" || typeof body.id === "number" ? body.id : null;
  const params = isObject(body.params) ? body.params : {};
  const args = isObject(params.arguments) ? params.arguments : {};
  return {
    id,
    tool: typeof params.name === "string" ? params.name : "",
    workspace: typeof args.workspace === "string" ? args.workspace : undefined,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tooBig(): ReadBody {
  return {
    ok: false,
    status: 413,
    message: `The request is too large: ${MAX_BODY_BYTES / 1024} KB at most. Send a smaller draft.`,
  };
}

// The body as text, or null once it passes MAX_BODY_BYTES (read no further than that).
async function readCapped(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
