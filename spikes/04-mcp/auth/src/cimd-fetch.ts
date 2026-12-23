import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";

// Workers' fetch cannot resolve a host once and pin its address, which is what
// @better-auth/cimd asks of the transport. Our answer (phase 8b, slice 0): fetch only
// from hosts we know, over https on the default port, and never follow a redirect.
// `extraHosts` lets the spike add its own tunnel host for the smoke test.
export function clientHostAllowlist(extraHosts: readonly string[]): ReadonlySet<string> {
  return new Set(["claude.ai", "chatgpt.com", "cursor.com", ...extraHosts]);
}

export function isAllowedMetadataUrl(raw: string, allowed: ReadonlySet<string>): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.port === "" &&
    allowed.has(url.hostname)
  );
}

const MAX_BYTES = 16 * 1024;
const TIMEOUT_MS = 5000;

export function allowlistedFetch(allowed: ReadonlySet<string>): ClientMetadataResourceFetch {
  return async (input, init) => {
    const raw = input instanceof Request ? input.url : String(input);
    if (!isAllowedMetadataUrl(raw, allowed)) {
      console.log(JSON.stringify({ event: "cimd.refused_host", host: safeHost(raw) }));
      throw new Error("client metadata host not allowed");
    }
    // Tried for chatgpt.com's 403 to the local runtime; it did not change it (README).
    const headers = new Headers(init?.headers);
    headers.set("user-agent", "Papertwig-MCP/0.1 (+https://papertwig.com)");
    const response = await fetch(raw, {
      ...init,
      headers,
      redirect: "manual",
      signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS),
    });
    // A redirect goes back to the plugin unfollowed; it rejects it.
    if (response.status >= 300 && response.status < 400) {
      console.log(JSON.stringify({ event: "cimd.redirect_refused", host: safeHost(raw) }));
      return response;
    }
    if (!response.ok) {
      console.log(
        JSON.stringify({
          event: "cimd.fetch_status",
          host: safeHost(raw),
          status: response.status,
          cfMitigated: response.headers.get("cf-mitigated"),
          server: response.headers.get("server"),
          sentHeaders: [...new Headers(init?.headers).keys()],
          body: (await response.clone().text()).slice(0, 120),
        }),
      );
    }
    const length = Number(response.headers.get("content-length") ?? "0");
    if (length > MAX_BYTES) throw new Error("client metadata too large");
    const body = await response.arrayBuffer();
    if (body.byteLength > MAX_BYTES) throw new Error("client metadata too large");
    return new Response(body, { status: response.status, headers: response.headers });
  };
}

function safeHost(raw: string): string {
  try {
    return new URL(raw).host;
  } catch {
    return "(invalid)";
  }
}
