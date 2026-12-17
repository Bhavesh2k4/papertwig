import { describe, expect, it } from "vitest";
import { inviteEmail } from "./invite.ts";

describe("inviteEmail", () => {
  const url = "https://app.papertwig.com/invite/abc_DEF-123";

  it("names who invited and where, with the link in both parts", () => {
    const email = inviteEmail({ workspaceName: "Acme", inviterName: "Priya", url });
    expect(email.subject).toBe("Priya invited you to Acme on Papertwig");
    expect(email.text).toContain(url);
    expect(email.html).toContain(`href="${url}"`);
    for (const part of [email.text, email.html]) expect(part).toContain("works once, for 7 days");
  });

  it("keeps people's names to one escaped line", () => {
    const email = inviteEmail({
      workspaceName: 'Hi\r\nBcc: x@y.z <b onclick="x">',
      inviterName: "<i>P</i>",
      url,
    });
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.html).not.toContain("<b ");
    expect(email.html).not.toContain("<i>");
    expect(email.html).toContain("&lt;b onclick=&quot;x&quot;&gt;");
  });
});
