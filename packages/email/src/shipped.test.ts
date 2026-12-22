import { describe, expect, it } from "vitest";
import { shippedEmail, unsubscribeHeaders } from "./shipped.ts";

const base = {
  projectName: "Acme",
  postTitle: "Dark mode is here",
  postUrl: "https://acme.papertwig.link/changelog/dark-mode",
  unsubscribeUrl: "https://acme.papertwig.link/feedback/unsubscribe?v=1&t=x",
};

describe("shippedEmail", () => {
  it("names the one idea in the subject, links the post and the unsubscribe", () => {
    const email = shippedEmail({ ...base, ideas: ["Dark mode"] });
    expect(email.subject).toBe("Acme: Dark mode shipped");
    expect(email.text).toContain(
      "You voted for “Dark mode” on the Acme feedback board. It's here.",
    );
    expect(email.text).toContain(base.postUrl);
    expect(email.text).toContain(`Unsubscribe from Acme's updates: ${base.unsubscribeUrl}`);
    expect(email.html).toContain(`<a href="${base.postUrl}">Read “Dark mode is here”</a>`);
    expect(email.html).toContain(
      'href="https://acme.papertwig.link/feedback/unsubscribe?v=1&amp;t=x"',
    );
  });

  it("lists several ideas once, with the post as the subject", () => {
    const email = shippedEmail({ ...base, ideas: ["CSV", "Dark mode", "Slack"] });
    expect(email.subject).toBe("Acme: Dark mode is here");
    expect(email.text).toContain("You voted for “CSV”, “Dark mode” and “Slack”");
    expect(email.text).toContain("They're here.");
    const many = shippedEmail({ ...base, ideas: ["a", "b", "c", "d", "e", "f", "g"] });
    expect(many.text).toContain("“a”, “b”, “c”, “d”, “e” and 2 more");
  });

  it("escapes the owner's text and keeps it to one line", () => {
    const email = shippedEmail({
      ...base,
      projectName: "<b>Acme</b>\nBcc: x@y.z",
      postTitle: 'Dark "mode" & more',
      ideas: ["<script>x</script>"],
    });
    expect(email.subject).not.toContain("\n");
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<b>Acme");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("Dark &quot;mode&quot; &amp; more");
  });
});

describe("unsubscribeHeaders", () => {
  it("offers one-click unsubscribe", () => {
    expect(unsubscribeHeaders(base.unsubscribeUrl)).toEqual({
      "List-Unsubscribe": `<${base.unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });
});
