import {
  readUnsubscribe,
  UNSUBSCRIBE_CONFIRM_PATH,
  UNSUBSCRIBE_PATH,
  unsubscribeUrl,
} from "@papertwig/core/changelog-notice";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { importVoterKey } from "@papertwig/core/vote";
import { describe, expect, it, vi } from "vitest";
import { handleUnsubscribe, type UnsubscribeDeps } from "./unsubscribe.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;
const ORIGIN = "https://acme.papertwig.link";
const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(8)));
const VOTER = "0190a000-0000-7000-8000-000000000001";

function deps(over: Partial<UnsubscribeDeps> = {}) {
  return {
    site,
    page: UNSUBSCRIBE_PATH,
    read: async (query) =>
      readUnsubscribe(await importVoterKey(KEY), query.get("v"), query.get("t")),
    unsubscribe: vi.fn<UnsubscribeDeps["unsubscribe"]>(async () => true),
    ...over,
  } satisfies UnsubscribeDeps;
}

async function post(url: string, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: { host: new URL(url).host, ...headers },
    body: "List-Unsubscribe=One-Click",
  });
}

const link = async () =>
  unsubscribeUrl(await importVoterKey(KEY), ORIGIN, VOTER, UNSUBSCRIBE_CONFIRM_PATH);

describe("handleUnsubscribe", () => {
  it("one-click from a mail client unsubscribes that voter on this project", async () => {
    const d = deps();
    const res = await handleUnsubscribe(await post(await link()), d);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("Unsubscribed.");
    expect(d.unsubscribe).toHaveBeenCalledWith("acme", VOTER);
  });

  it("the page's button goes back to the page, saying it's done", async () => {
    const d = deps();
    const res = await handleUnsubscribe(await post(await link(), { origin: ORIGIN }), d);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toMatch(/^\/feedback\/unsubscribe\?v=.+&t=.+&status=done$/);
  });

  it("refuses a forged or altered link, and another project's voter, changing nothing", async () => {
    const d = deps();
    const url = new URL(await link());
    url.searchParams.set("v", "0190a000-0000-7000-8000-000000000002");
    expect((await handleUnsubscribe(await post(url.href), d)).status).toBe(404);
    url.searchParams.set("v", VOTER);
    url.searchParams.set("t", "AAAA");
    expect((await handleUnsubscribe(await post(url.href), d)).status).toBe(404);
    expect(d.unsubscribe).not.toHaveBeenCalled();
    const elsewhere = deps({ unsubscribe: vi.fn(async () => false) });
    const page = await handleUnsubscribe(await post(await link(), { origin: ORIGIN }), elsewhere);
    expect(page.headers.get("location")).toContain("status=invalid");
  });

  it("is not found off a project's host", async () => {
    const d = deps();
    const res = await handleUnsubscribe(
      await post(`https://papertwig.link${UNSUBSCRIBE_CONFIRM_PATH}?v=${VOTER}&t=x`),
      d,
    );
    expect(res.status).toBe(404);
    expect(d.unsubscribe).not.toHaveBeenCalled();
  });
});
