import { describe, expect, it } from "vitest";
import { emailCodeEmail } from "./email-code.ts";

describe("emailCodeEmail", () => {
  it("puts the code in the subject and both parts, and says how long it works", () => {
    const email = emailCodeEmail({ formName: "Apply", code: "012345", minutes: 10 });
    expect(email.subject).toBe("012345 is your code for Apply");
    for (const part of [email.text, email.html]) {
      expect(part).toContain("012345");
      expect(part).toContain("10 minutes");
    }
  });

  it("keeps the owner's form name to one escaped line", () => {
    const email = emailCodeEmail({ formName: "Hi\r\nBcc: x@y.z <b>", code: "012345", minutes: 10 });
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.html).toContain("&lt;b&gt;");
  });
});
