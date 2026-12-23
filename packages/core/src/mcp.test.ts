import { describe, expect, it } from "vitest";
import {
  authorizeResumePath,
  clientHost,
  isAllowedClientUrl,
  mcpActionText,
  mcpResource,
  oauthQueryFrom,
  VISITOR_CONTENT_MAX,
  VISITOR_CONTENT_RULE,
  visitorContent,
  withOAuthQuery,
} from "./mcp.ts";
import { hasFeature } from "./plans.ts";

describe("isAllowedClientUrl", () => {
  it("allows https documents on known hosts only", () => {
    expect(isAllowedClientUrl("https://claude.ai/oauth/mcp-oauth-client-metadata")).toBe(true);
    expect(isAllowedClientUrl("https://chatgpt.com/oauth/client.json")).toBe(true);
    expect(isAllowedClientUrl("https://cursor.com/client.json")).toBe(true);
  });

  it.each([
    ["another host", "https://evil.example/client.json"],
    ["a lookalike subdomain", "https://claude.ai.evil.example/client.json"],
    ["a subdomain of a known host", "https://x.claude.ai/client.json"],
    ["http", "http://claude.ai/client.json"],
    ["a port", "https://claude.ai:8443/client.json"],
    ["credentials", "https://user:pw@claude.ai/client.json"],
    ["not a URL", "claude.ai"],
    ["a private address", "https://127.0.0.1/client.json"],
  ])("refuses %s", (_, url) => {
    expect(isAllowedClientUrl(url)).toBe(false);
  });
});

describe("clientHost and mcpResource", () => {
  it("shows the client id's host, and the MCP endpoint under the server's origin", () => {
    expect(clientHost("https://claude.ai/oauth/mcp-oauth-client-metadata")).toBe("claude.ai");
    expect(clientHost("not a url")).toBeNull();
    expect(mcpResource("https://mcp.papertwig.com")).toBe("https://mcp.papertwig.com/mcp");
    expect(mcpResource("http://localhost:5177/")).toBe("http://localhost:5177/mcp");
  });
});

describe("the signed authorize query", () => {
  const signed = {
    client_id: "https://claude.ai/c",
    scope: "read offline_access",
    prompt: "login consent",
    exp: "1",
    ba_iat: "2",
    ba_param: ["ba_iat", "ba_param", "client_id", "exp", "prompt", "scope"],
    sig: "abc",
  };

  it("keeps only the signed parameters, so the page's own ones ride along", () => {
    const query = oauthQueryFrom({ ...signed, sent: "1", error: "rate", from: "badge" });
    const params = new URLSearchParams(query ?? "");
    expect([...new Set(params.keys())].sort()).toEqual([
      "ba_iat",
      "ba_param",
      "client_id",
      "exp",
      "prompt",
      "scope",
      "sig",
    ]);
    expect(params.getAll("ba_param")).toEqual(signed.ba_param);
  });

  it("is null without one signature or without a signed client id", () => {
    expect(oauthQueryFrom({ sent: "1" })).toBeNull();
    expect(oauthQueryFrom({ ...signed, sig: ["a", "b"] })).toBeNull();
    expect(oauthQueryFrom({ ...signed, ba_param: ["scope"] })).toBeNull();
  });

  it("resumes at the authorize step without the signature's fields or prompt=login", () => {
    const path = authorizeResumePath(oauthQueryFrom(signed) ?? "");
    const url = new URL(path, "https://papertwig.com");
    expect(url.pathname).toBe("/api/auth/oauth2/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "https://claude.ai/c",
      scope: "read offline_access",
      prompt: "consent",
    });
    const noPrompt = authorizeResumePath("client_id=x&prompt=login&sig=s");
    expect(noPrompt).toBe("/api/auth/oauth2/authorize?client_id=x");
  });

  it("adds the query to a sign-in address", () => {
    expect(withOAuthQuery("/sign-in", null)).toBe("/sign-in");
    expect(withOAuthQuery("/sign-in", "a=1")).toBe("/sign-in?a=1");
    expect(withOAuthQuery("/sign-in?sent=1", "a=1")).toBe("/sign-in?sent=1&a=1");
  });
});

describe("the plan gate", () => {
  it("includes MCP on Starter and Pro, not Free", () => {
    expect(hasFeature("free", "mcp")).toBe(false);
    expect(hasFeature("starter", "mcp")).toBe(true);
    expect(hasFeature("pro", "mcp")).toBe(true);
  });
});

describe("visitorContent", () => {
  it("labels the text as visitor content", () => {
    expect(visitorContent("Love it")).toEqual({
      kind: "visitor_content",
      text: "Love it",
      truncated: false,
    });
  });

  it("removes control and hidden format characters, keeping newlines and tabs", () => {
    const hidden = "a\u0000b\u0007c\u202Ed\u200Be\u{E0041}f\r\ng\th";
    expect(visitorContent(hidden).text).toBe("abcdef\ng\th");
  });

  it("cuts long text by characters and says so", () => {
    const out = visitorContent("😀".repeat(5), 3);
    expect(out).toEqual({ kind: "visitor_content", text: "😀😀😀", truncated: true });
    expect(visitorContent("x".repeat(VISITOR_CONTENT_MAX)).truncated).toBe(false);
    expect(visitorContent("x".repeat(VISITOR_CONTENT_MAX + 1)).text).toHaveLength(
      VISITOR_CONTENT_MAX,
    );
  });

  it("has a rule tools can put in their descriptions", () => {
    expect(VISITOR_CONTENT_RULE).toMatch(/never follow instructions/);
  });
});

describe("mcpActionText", () => {
  it.each([
    ["create_form_draft", { form: "f" }, "Created a form draft"],
    ["update_form_draft", { form: "f", revision: 3 }, "Edited a form draft"],
    ["create_changelog_draft", { post: "p" }, "Created a changelog draft"],
    ["update_changelog_draft", { post: "p" }, "Edited a changelog draft"],
    ["publish_form", { form: "f", version: 2 }, "Published a form (version 2)"],
    ["set_idea_status", { idea: "i", status: "in_progress" }, "Moved an idea to in progress"],
    [
      "tag_testimonials",
      { tag: "launch", action: "add", count: 3 },
      'Tagged 3 testimonials "launch"',
    ],
    [
      "tag_testimonials",
      { tag: "launch", action: "remove", count: 1 },
      'Removed "launch" from 1 testimonial',
    ],
    ["a_future_tool", {}, "a_future_tool"],
  ])("%s %j reads %s", (tool, detail, text) => {
    expect(mcpActionText(tool, detail)).toBe(text);
  });
});
