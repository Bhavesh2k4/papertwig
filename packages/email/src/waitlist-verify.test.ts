import { describe, expect, it } from "vitest";
import { waitlistVerifyEmail } from "./waitlist-verify.ts";

describe("waitlistVerifyEmail", () => {
  const url = "https://launch.papertwig.link/verify?token=abc_DEF-123";

  it("names the waitlist and puts the link in both parts", () => {
    const email = waitlistVerifyEmail({ formName: "Launch list", url });
    expect(email.subject).toBe("Confirm your email for Launch list");
    expect(email.text).toContain(url);
    expect(email.html).toContain(`href="${url}"`);
    expect(email.html).toContain("Confirm my email");
  });

  it("says the link keeps working as the person's status link", () => {
    const email = waitlistVerifyEmail({ formName: "Launch list", url });
    for (const part of [email.text, email.html]) {
      expect(part).toContain("Confirm within 7 days");
      expect(part).toContain("shows your place on the waitlist");
      expect(part).not.toContain("works once");
    }
  });

  it("keeps the owner's form name to one escaped line", () => {
    const email = waitlistVerifyEmail({ formName: 'Hi\r\nBcc: x@y.z <b onclick="x">', url });
    expect(email.subject).toBe('Confirm your email for Hi Bcc: x@y.z <b onclick="x">');
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.html).not.toContain("<b ");
    expect(email.html).toContain("&lt;b onclick=&quot;x&quot;&gt;");
  });
});
