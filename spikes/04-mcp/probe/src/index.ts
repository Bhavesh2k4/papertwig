// Fetches fixed public URLs only (no input from the request) and reports status codes.
const URLS = [
  "https://chatgpt.com/oauth/client.json",
  "https://chatgpt.com/oauth/jwks.json",
  "https://claude.ai/oauth/mcp-oauth-client-metadata",
];

export default {
  async fetch(): Promise<Response> {
    const results = [];
    for (const url of URLS) {
      for (const userAgent of [null, "Papertwig-MCP/0.1 (+https://papertwig.com)"]) {
        const headers = new Headers({ accept: "application/json" });
        if (userAgent) headers.set("user-agent", userAgent);
        const response = await fetch(url, { headers, redirect: "manual" });
        const body = await response.text();
        results.push({
          url,
          userAgent: Boolean(userAgent),
          status: response.status,
          json: body.trimStart().startsWith("{"),
          colo: response.headers.get("cf-ray")?.split("-")[1] ?? null,
        });
      }
    }
    return Response.json(results);
  },
} satisfies ExportedHandler;
