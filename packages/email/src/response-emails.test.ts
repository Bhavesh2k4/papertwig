import { describe, expect, it } from "vitest";
import { responseNotifyEmail, thankYouEmail } from "./response-emails.ts";

describe("responseNotifyEmail (slice 4b)", () => {
  it("names the form and links to its responses, with no answers", () => {
    const email = responseNotifyEmail({
      formName: "Beta <signup>",
      url: "https://app.example/dashboard/forms/f1/responses",
    });
    expect(email.subject).toBe("New response to Beta <signup>");
    expect(email.text).toContain("https://app.example/dashboard/forms/f1/responses");
    expect(email.html).toContain("Beta &lt;signup&gt;");
    expect(email.html).not.toContain("<signup>");
  });
});

describe("thankYouEmail (slice 4b)", () => {
  it("has the fixed heading, the owner's message escaped with its lines, and the footer", () => {
    const email = thankYouEmail({ formName: "Survey", message: "Thanks!\n<b>We</b> read it." });
    expect(email.subject).toBe("Thanks for your response to Survey");
    expect(email.text).toContain("Thanks!\n<b>We</b> read it.");
    expect(email.html).toContain("Thanks!<br>&lt;b&gt;We&lt;/b&gt; read it.");
    expect(email.text).toContain("this address was entered on Survey");
    expect(email.html).not.toContain("<a ");
  });

  it("leaves the message out when there is none", () => {
    const email = thankYouEmail({ formName: "Survey", message: "  " });
    expect(email.text.split("\n\n")).toHaveLength(2);
  });
});
