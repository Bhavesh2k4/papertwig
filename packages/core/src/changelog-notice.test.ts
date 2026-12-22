import { describe, expect, it } from "vitest";
import {
  ChangelogNotifyPayload,
  readUnsubscribe,
  UNSUBSCRIBE_PATH,
  unsubscribeToken,
  unsubscribeUrl,
} from "./changelog-notice.ts";
import { importVoterKey, voterCookieValue } from "./vote.ts";

const ID = "0193a9f2-7b1c-7c3e-9a4b-1234567890ab";
const OTHER = "0193a9f2-7b1c-7c3e-9a4b-1234567890ac";
const keyOf = (fill: number) =>
  importVoterKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(fill))));

describe("unsubscribe links", () => {
  it("name the voter, signed; the page reads them back", async () => {
    const key = await keyOf(1);
    const url = new URL(await unsubscribeUrl(key, "https://acme.papertwig.link", ID));
    expect(url.origin + url.pathname).toBe(`https://acme.papertwig.link${UNSUBSCRIBE_PATH}`);
    expect(url.searchParams.get("v")).toBe(ID);
    expect(await readUnsubscribe(key, url.searchParams.get("v"), url.searchParams.get("t"))).toBe(
      ID,
    );
  });

  it("refuse another voter's token, another key, a vote cookie's signature, junk", async () => {
    const key = await keyOf(1);
    const token = await unsubscribeToken(key, ID);
    expect(await readUnsubscribe(key, OTHER, token)).toBeNull();
    expect(await readUnsubscribe(await keyOf(2), ID, token)).toBeNull();
    const cookieSig = (await voterCookieValue(key, ID)).split(".")[1];
    expect(await readUnsubscribe(key, ID, cookieSig)).toBeNull();
    for (const [v, t] of [
      [ID, ""],
      [ID, "!!"],
      ["not-a-uuid", token],
      [null, token],
      [ID, undefined],
    ]) {
      expect(await readUnsubscribe(key, v, t)).toBeNull();
    }
  });
});

describe("the notify job's payload", () => {
  it("needs a post and an origin", () => {
    expect(ChangelogNotifyPayload.safeParse({ postId: ID, site: "https://a.test" }).success).toBe(
      true,
    );
    expect(ChangelogNotifyPayload.safeParse({ postId: "x", site: "https://a.test" }).success).toBe(
      false,
    );
    expect(ChangelogNotifyPayload.safeParse({ postId: ID }).success).toBe(false);
  });
});
