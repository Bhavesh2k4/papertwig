import { describe, expect, it } from "vitest";
import { responseNotifyEmail, thankYouEmail, thankYouSender } from "./response-emails.ts";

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

describe("thankYouEmail (Phase 10)", () => {
  const email = (over: Partial<Parameters<typeof thankYouEmail>[0]> = {}) =>
    thankYouEmail({ formName: "Survey", subject: "Thanks", body: [[{ text: "Hi" }]], ...over });

  it("has the owner's lines, escaped, with their looks and links, then the footer", () => {
    const { subject, text, html } = email({
      body: [
        [{ text: "Hi <b>Ada</b>" }],
        [{ text: "bye" }],
        [],
        [{ text: "See " }, { text: "us", bold: true, link: "https://acme.test/?a=1&b=2" }],
      ],
    });
    expect(subject).toBe("Thanks");
    expect(html).toContain("<p>Hi &lt;b&gt;Ada&lt;/b&gt;<br>bye</p>");
    expect(html).toContain(
      '<p>See <a href="https://acme.test/?a=1&amp;b=2"><strong>us</strong></a></p>',
    );
    expect(text).toContain("bye\n\nSee us (https://acme.test/?a=1&b=2)");
    expect(text).toContain("this address was entered on Survey");
  });

  it("keeps the subject to one line and never empty", () => {
    expect(email({ subject: "Hi\r\nBcc: x@y.test" }).subject).toBe("Hi Bcc: x@y.test");
    expect(email({ subject: "  " }).subject).toBe("Thanks for your response to Survey");
  });
});

describe("thankYouSender", () => {
  const from = "Papertwig <hello@mail.test>";
  it("names the owner's project and us, at our address", () => {
    expect(thankYouSender("Acme", from)).toBe("Acme via Papertwig <hello@mail.test>");
    expect(thankYouSender("Café & Söhne", "hello@mail.test")).toBe(
      "Café & Söhne via Papertwig <hello@mail.test>",
    );
  });

  it("cannot change the address or pass for us", () => {
    expect(thankYouSender('Eve" <eve@evil.test>,\r\nBcc: x', from)).toBe(
      "Eve eve evil.test Bcc x via Papertwig <hello@mail.test>",
    );
    for (const name of ["", " <> ", "PaperTwig Security"]) {
      expect(thankYouSender(name, from), name).toBe(from);
    }
  });
});
