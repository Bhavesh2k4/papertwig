import { describe, expect, it } from "vitest";
import { boardVerifyEmail } from "./board-verify.ts";

describe("boardVerifyEmail", () => {
  it("names the project on one line, escaped, and links once in each part", () => {
    const url = "https://acme.papertwig.link/feedback/verify?token=abc&x=1";
    const email = boardVerifyEmail({ projectName: "Acme <b>\nApp", url });
    expect(email.subject).toBe("Confirm your vote on Acme <b> App");
    expect(email.text).toContain(url);
    expect(email.html).toContain("Acme &lt;b&gt; App");
    expect(email.html).not.toContain("<b>");
    expect(email.html).toContain(
      'href="https://acme.papertwig.link/feedback/verify?token=abc&amp;x=1"',
    );
  });

  it("words a comment's link for a comment (slice 4)", () => {
    const url = "https://acme.papertwig.link/feedback/verify?token=abc";
    const email = boardVerifyEmail({ projectName: "Acme", url, kind: "comment" });
    expect(email.subject).toBe("Confirm your comment on Acme");
    expect(email.text).toContain("Confirm your email to post your comment:");
    expect(email.html).toContain(">Post my comment</a>");
    expect(boardVerifyEmail({ projectName: "Acme", url }).subject).toBe(
      "Confirm your vote on Acme",
    );
  });
});
