import { REPORT_ERRORS } from "@papertwig/core/comment";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { describe, expect, it, vi } from "vitest";
import { handleReport, type ReportDeps } from "./comment-report.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;
const HOST = "acme.papertwig.link";
const COMMENT = "0190a000-0000-7000-8000-0000000000c1";

function deps(over: Partial<ReportDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    report: vi.fn<ReportDeps["report"]>(async () => true),
    ...over,
  } satisfies ReportDeps;
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://${HOST}/feedback/comment/report`, {
    method: "POST",
    headers: {
      host: HOST,
      origin: `https://${HOST}`,
      "content-type": "application/json",
      "cf-connecting-ip": "203.0.113.9",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("handleReport", () => {
  it("counts the report for the host's project", async () => {
    const d = deps();
    const res = await handleReport(post({ commentId: COMMENT }), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(d.report).toHaveBeenCalledWith("acme", COMMENT);
    expect(d.allow).toHaveBeenCalledWith("report:203.0.113.9");
  });

  it("answers the same for a comment that doesn't show", async () => {
    const d = deps({ report: vi.fn(async () => false) });
    const res = await handleReport(post({ commentId: COMMENT }), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("refuses another site, too many, a bad body and an unknown host, storing nothing", async () => {
    const cases: [Request, Partial<ReportDeps>, number, string][] = [
      [
        post({ commentId: COMMENT }, { origin: "https://evil.example" }),
        {},
        403,
        REPORT_ERRORS.failed,
      ],
      [
        post({ commentId: COMMENT }),
        { allow: vi.fn(async () => false) },
        429,
        REPORT_ERRORS.tooMany,
      ],
      [post({ commentId: "nope" }), {}, 400, REPORT_ERRORS.failed],
      [post("{"), {}, 400, REPORT_ERRORS.failed],
      [post({ commentId: COMMENT }, { host: "papertwig.com" }), {}, 404, REPORT_ERRORS.failed],
    ];
    for (const [request, over, status, message] of cases) {
      const d = deps(over);
      const res = await handleReport(request, d);
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ ok: false, message });
      expect(d.report).not.toHaveBeenCalled();
    }
  });
});
